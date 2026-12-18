"""Spending calculations for budgets (#569).

Every helper here answers "how much was spent" for a category or macro group
in the budget's currency. Conversion is delegated to
``services.aggregation`` so budgets follow the same FX contract as the
dashboard and Gastos (#508c/#508d): rows are never summed nominally.
"""

from calendar import monthrange
from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models import Category, Expense
from app.services.access import scoped_user_ids_for
from app.services.aggregation import fallback_rate as resolve_fallback_rate
from app.services.aggregation import spending_breakdown_from_rows


def group_user_ids(user_id: int, db: Session) -> list[int]:
    """Canonical tenant scope."""
    return scoped_user_ids_for(user_id, db)


def converted_spending(rows, db: Session, target: str = "ARS") -> float:
    """Convert budget rows to the budget's currency, never summing nominally."""
    if target == "USD":
        fallback = resolve_fallback_rate(db)
        rate = float(fallback["rate"]) if fallback and fallback.get("rate") else None
        total = 0.0
        for amount, currency, _fx_rate, _fx_date, _fx_source in rows:
            if (currency or "ARS") == "USD":
                total += abs(float(amount))
            elif (currency or "ARS") == "ARS" and rate:
                total += abs(float(amount)) / rate
        return round(total, 2)

    needs_fallback = any(
        (currency or "ARS") != "ARS" and fx_rate is None
        for _amount, currency, fx_rate, _fx_date, _fx_source in rows
    )
    fallback = resolve_fallback_rate(db) if needs_fallback else None
    return spending_breakdown_from_rows(
        (
            (abs(float(amount)), currency, fx_rate, fx_date, fx_source)
            for amount, currency, fx_rate, fx_date, fx_source in rows
        ),
        fallback=fallback,
    ).converted_total


@dataclass
class CategorySpendingStats:
    """Pre-computed spending metrics for one category (including direct children)."""

    spent_month: float
    avg_monthly: float
    months_with_data: int
    has_any_expenses: bool


@dataclass
class CategorySpendingCache:
    """Batch-loaded expenses so summaries/overviews avoid per-category queries."""

    stats: dict[int, CategorySpendingStats]
    month_rows_by_category: dict[int, list[tuple]]

    def spent_for_ids(self, db: Session, category_ids: list[int], currency: str) -> float:
        rows: list[tuple] = []
        for category_id in category_ids:
            rows.extend(self.month_rows_by_category.get(int(category_id), []))
        if not rows:
            return 0.0
        return converted_spending(rows, db, currency)


def _expense_rows_by_category(
    db: Session,
    uid_list: list[int],
    category_ids: list[int],
    start: date,
    end: date,
) -> dict[int, list[tuple]]:
    if not category_ids:
        return {}
    rows = (
        db.query(
            Expense.category_id,
            Expense.amount,
            Expense.currency,
            Expense.fx_rate,
            Expense.fx_rate_date,
            Expense.fx_rate_source,
        )
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id.in_(category_ids),
            Expense.date >= start,
            Expense.date <= end,
            Expense.is_income == False,  # noqa: E712
        )
        .all()
    )
    grouped: dict[int, list[tuple]] = {}
    for category_id, amount, currency, fx_rate, fx_date, fx_source in rows:
        if category_id is None:
            continue
        grouped.setdefault(int(category_id), []).append(
            (amount, currency, fx_rate, fx_date, fx_source)
        )
    return grouped


def build_category_spending_cache(
    db: Session,
    categories: list[Category],
    uid_list: list[int],
    year: int,
    month: int,
    currency: str = "ARS",
) -> CategorySpendingCache:
    """Compute month/avg/evidence/history metrics with a constant query count."""
    category_ids = [int(cat.id) for cat in categories if cat.id is not None]
    if not category_ids:
        return CategorySpendingCache(stats={}, month_rows_by_category={})

    category_id_set = set(category_ids)
    children_by_parent: dict[int, list[int]] = {}
    for cat in categories:
        if cat.id is None or cat.parent_id is None:
            continue
        parent_id = int(cat.parent_id)
        if parent_id in category_id_set:
            children_by_parent.setdefault(parent_id, []).append(int(cat.id))

    def _collect(rows_map: dict[int, list[tuple]], ids: list[int]) -> list[tuple]:
        collected: list[tuple] = []
        for item_id in ids:
            collected.extend(rows_map.get(item_id, []))
        return collected

    start = date(year, month, 1)
    end = date(year, month, monthrange(year, month)[1])
    month_rows = _expense_rows_by_category(db, uid_list, category_ids, start, end)

    today = date.today()
    period_rows: list[dict[int, list[tuple]]] = []
    for i in range(3):
        month_date = today.replace(day=1) - timedelta(days=30 * i)
        period_start = month_date.replace(day=1)
        period_end = period_start.replace(day=monthrange(period_start.year, period_start.month)[1])
        period_rows.append(
            _expense_rows_by_category(db, uid_list, category_ids, period_start, period_end)
        )

    any_rows = (
        db.query(Expense.category_id)
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id.in_(category_ids),
            Expense.is_income == False,  # noqa: E712
        )
        .distinct()
        .all()
    )
    any_expense_ids = {int(row[0]) for row in any_rows if row[0] is not None}

    stats: dict[int, CategorySpendingStats] = {}
    for category_id in category_ids:
        ids = [category_id, *children_by_parent.get(category_id, [])]
        spent_month = converted_spending(_collect(month_rows, ids), db, currency)
        period_totals: list[float] = []
        months_with_data = 0
        for rows_map in period_rows:
            combined = _collect(rows_map, ids)
            period_totals.append(converted_spending(combined, db, currency))
            if combined:
                months_with_data += 1
        avg_monthly = sum(period_totals) / len(period_totals) if period_totals else 0.0
        stats[category_id] = CategorySpendingStats(
            spent_month=spent_month,
            avg_monthly=avg_monthly,
            months_with_data=months_with_data,
            has_any_expenses=category_id in any_expense_ids,
        )
    return CategorySpendingCache(stats=stats, month_rows_by_category=month_rows)


def spending_for_category(
    category_id: int,
    year: int,
    month: int,
    uid_list: list[int],
    db: Session,
    currency: str = "ARS",
) -> float:
    """Get total spending for a category in a given month (including children)."""
    cat_ids = [category_id]
    children = db.query(Category).filter(Category.parent_id == category_id).all()
    cat_ids.extend([int(c.id) for c in children])

    start = date(year, month, 1)
    end = date(year, month, monthrange(year, month)[1])

    rows = (
        db.query(
            Expense.amount,
            Expense.currency,
            Expense.fx_rate,
            Expense.fx_rate_date,
            Expense.fx_rate_source,
        )
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id.in_(cat_ids),
            Expense.date >= start,
            Expense.date <= end,
            Expense.is_income == False,
        )
        .all()
    )
    return converted_spending(rows, db, currency)


def has_any_expenses(category_id: int, uid_list: list[int], db: Session) -> bool:
    """Check if a category has ever had any expenses (any month)."""
    count = (
        db.query(Expense)
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id == category_id,
            Expense.is_income == False,
        )
        .count()
    )
    return count > 0


def spending_for_group(
    group_name: str,
    year: int,
    month: int,
    uid_list: list[int],
    db: Session,
    currency: str = "ARS",
) -> float:
    """Get total spending for a macro group in a given month."""
    cat_ids = [c.id for c in db.query(Category).filter(Category.budget_group == group_name).all()]

    start = date(year, month, 1)
    end = date(year, month, monthrange(year, month)[1])

    rows = (
        db.query(
            Expense.amount,
            Expense.currency,
            Expense.fx_rate,
            Expense.fx_rate_date,
            Expense.fx_rate_source,
        )
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id.in_(cat_ids),
            Expense.date >= start,
            Expense.date <= end,
            Expense.is_income == False,
        )
        .all()
    )
    return converted_spending(rows, db, currency)


def avg_monthly_spending(
    category_id: int, uid_list: list[int], db: Session, currency: str = "ARS"
) -> float:
    """Get average monthly spending for a category over the last 3 months."""
    today = date.today()
    cat_ids = [category_id]
    children = db.query(Category).filter(Category.parent_id == category_id).all()
    cat_ids.extend([int(c.id) for c in children])

    monthly_totals: list[float] = []
    for i in range(3):
        month_date = today.replace(day=1) - timedelta(days=30 * i)
        start = month_date.replace(day=1)
        end = start.replace(day=monthrange(start.year, start.month)[1])

        rows = (
            db.query(
                Expense.amount,
                Expense.currency,
                Expense.fx_rate,
                Expense.fx_rate_date,
                Expense.fx_rate_source,
            )
            .filter(
                Expense.user_id.in_(uid_list),
                Expense.category_id.in_(cat_ids),
                Expense.date >= start,
                Expense.date <= end,
                Expense.is_income == False,
            )
            .all()
        )
        monthly_totals.append(converted_spending(rows, db, currency))

    return sum(monthly_totals) / len(monthly_totals) if monthly_totals else 0


def months_with_spending(category_id: int, uid_list: list[int], db: Session) -> int:
    """Count how many of the last 3 months have spending (evidence for averages)."""
    today = date.today()
    cat_ids = [category_id]
    children = db.query(Category).filter(Category.parent_id == category_id).all()
    cat_ids.extend([int(c.id) for c in children])

    months = 0
    for i in range(3):
        month_date = today.replace(day=1) - timedelta(days=30 * i)
        start = month_date.replace(day=1)
        end = start.replace(day=monthrange(start.year, start.month)[1])

        exists = (
            db.query(Expense.id)
            .filter(
                Expense.user_id.in_(uid_list),
                Expense.category_id.in_(cat_ids),
                Expense.date >= start,
                Expense.date <= end,
                Expense.is_income == False,
            )
            .first()
        )
        if exists is not None:
            months += 1
    return months
