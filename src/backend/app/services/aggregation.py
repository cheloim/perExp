"""Single definition of spending and the per-currency aggregation contract (#508/#509).

Dashboard, Gastos and the assistant must agree on what a "gasto" is. The rule
is explicit here: an expense is a positive amount with ``is_income == False``.
Income is counted separately.

A total is never a mix of nominal ARS and USD. Callers get:

* ``totals``: one bucket per currency, in the original currency.
* ``converted_total``: ARS, using each expense's ``fx_rate`` snapshot.
* ``rate``, ``rate_date`` and ``rate_source``: the single rate used, or
  ``None``/``"mixed"`` when the rows carry different snapshots.
* ``missing_fx``: non-ARS rows without a snapshot and without a fallback.
"""

from __future__ import annotations

from collections.abc import Iterable
from datetime import date

from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.domain.budgets.spending import (
    SpendingBreakdown as SpendingBreakdown,
)
from app.domain.budgets.spending import (
    spending_breakdown_from_rows as spending_breakdown_from_rows,
)
from app.models import Expense


def spending_condition():
    """SQLAlchemy predicate for the single definition of spending."""
    return Expense.is_income.is_(False)


def fallback_rate(db: Session | None = None) -> dict | None:
    """Most recent persisted BNA rate, or None.

    Reads ``fx_rates`` instead of the network so a read endpoint stays
    deterministic and testable. The tables are seeded by the FX refresh job.
    """
    if db is not None:
        from app.models import FxRate

        row = db.query(FxRate).order_by(FxRate.date.desc(), FxRate.id.desc()).first()
        if row is None:
            return None
        return {
            "rate": row.rate,
            "date": row.date.isoformat(),
            "source": row.source,
        }

    from app.services import fx

    try:
        return fx.get_usd_rate("budget")
    except fx.FxUnavailableError:
        return None


def spending_breakdown_from_expenses(
    expenses: Iterable[Expense], fallback: dict | None = None
) -> SpendingBreakdown:
    return spending_breakdown_from_rows(
        (
            (
                expense.amount,
                expense.currency,
                expense.fx_rate,
                expense.fx_rate_date,
                expense.fx_rate_source,
            )
            for expense in expenses
        ),
        fallback=fallback,
    )


def spending_breakdown(
    db: Session,
    user_ids: list[int],
    start: date | None = None,
    end: date | None = None,
    fallback: dict | None = None,
) -> SpendingBreakdown:
    """Spending grouped by currency for a user scope and date range."""
    query = db.query(
        Expense.amount,
        Expense.currency,
        Expense.fx_rate,
        Expense.fx_rate_date,
        Expense.fx_rate_source,
    ).filter(Expense.user_id.in_(user_ids), spending_condition())
    if start is not None:
        query = query.filter(Expense.date >= start)
    if end is not None:
        query = query.filter(Expense.date <= end)
    return spending_breakdown_from_rows(query.all(), fallback=fallback)


def spending_totals(
    db: Session,
    user_ids: list[int],
    start: date | None = None,
    end: date | None = None,
) -> dict[str, float]:
    """Spending grouped by currency; never a mixed total."""
    return spending_breakdown(db, user_ids, start, end).totals


def income_totals(
    db: Session,
    user_ids: list[int],
    start: date | None = None,
    end: date | None = None,
) -> dict[str, float]:
    """Income grouped by currency."""
    query = db.query(
        Expense.currency,
        func.coalesce(func.sum(Expense.amount), 0.0),
    ).filter(Expense.user_id.in_(user_ids), Expense.is_income.is_(True))
    if start is not None:
        query = query.filter(Expense.date >= start)
    if end is not None:
        query = query.filter(Expense.date <= end)
    rows = query.group_by(Expense.currency).all()
    return {(currency or "ARS"): float(total) for currency, total in rows}


def ars_amount_expression(db: Session, user_ids: list[int]):
    """SQL expression that converts spending rows to ARS.

    Uses the expense snapshot; only rows without one take the persisted BNA
    fallback. If neither exists the row contributes 0, never a nominal USD.
    """
    needs_fallback = (
        db.query(Expense.id)
        .filter(
            Expense.user_id.in_(user_ids),
            spending_condition(),
            Expense.currency != "ARS",
            Expense.fx_rate.is_(None),
        )
        .first()
    )
    fallback = fallback_rate(db) if needs_fallback else None
    rate = func.coalesce(Expense.fx_rate, float(fallback["rate"]) if fallback else 0.0)
    return case(
        (func.coalesce(Expense.currency, "ARS") == "ARS", Expense.amount),
        else_=Expense.amount * rate,
    )


def to_ars(expense: Expense, fallback: dict | None = None) -> float:
    """Convert one expense to ARS with its snapshot, or the fallback rate."""
    if (expense.currency or "ARS") == "ARS":
        return expense.amount
    rate = expense.fx_rate or (fallback or {}).get("rate")
    return expense.amount * float(rate) if rate else 0.0
