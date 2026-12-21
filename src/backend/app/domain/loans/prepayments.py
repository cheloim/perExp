"""Pure prepayment rules for loans: fees, proration and reduce-term/installment.

Schedule rows are plain dictionaries so the domain has no ORM dependency. The
service adapters map ORM rows to and from this representation; the arithmetic
is exactly the same as the live schedule.
"""

from __future__ import annotations

import math
from datetime import date, timedelta
from decimal import Decimal
from typing import Any

from app.domain.loans._dates import add_months
from app.domain.loans._decimal import TWO_PLACES, _dec, _money
from app.domain.loans.amortization import amortization_rows, french_payment, monthly_rate

__all__ = [
    "fee_exemption_threshold",
    "is_fee_exempt",
    "prepayment_fee",
    "prorated_interest",
    "reduce_term_rows",
    "choose_prepayment_strategy",
    "recalculate_after_prepayment",
]

Row = dict[str, Any]


def fee_exemption_threshold(start_date: date, term_total: int) -> date:
    """The greater of 25% of the term (rounded up) and 180 days from start."""
    term_months = math.ceil(term_total * 0.25)
    by_term = add_months(start_date, term_months)
    by_days = start_date + timedelta(days=180)
    return max(by_term, by_days)


def is_fee_exempt(start_date: date, term_total: int, prepayment_date: date) -> bool:
    return prepayment_date >= fee_exemption_threshold(start_date, term_total)


def prepayment_fee(
    amount_ars: Decimal | int | float | str,
    fee_rate: Decimal | int | float | str,
    start_date: date,
    term_total: int,
    prepayment_date: date,
) -> Decimal:
    if is_fee_exempt(start_date, term_total, prepayment_date):
        return _money(0)
    return _money(_dec(amount_ars) * _dec(fee_rate))


def _row(item: Row) -> Row:
    return {
        **item,
        "amount": _dec(item["amount"]),
        "capital": _dec(item["capital"]),
        "interest": _dec(item["interest"]),
        "balance": _dec(item["balance"]),
    }


def _canceled(item: Row) -> Row:
    return {**item, "status": "canceled"}


def _apply_schedule(rows: list[Row], amortization: list[dict[str, Decimal]]) -> list[Row]:
    updated: list[Row] = []
    for item, row in zip(rows, amortization, strict=True):
        updated.append(
            {
                **item,
                "amount": row["amount"],
                "capital": row["capital"],
                "interest": row["interest"],
                "balance": row["balance"],
            }
        )
    return updated


def prorated_interest(
    period_end: date,
    tna: Decimal | int | float | str,
    old_balance: Decimal | int | float | str,
    new_balance: Decimal | int | float | str,
    prepayment_date: date,
) -> Decimal:
    """Interest for the next coupon split at the prepayment date."""
    period_start = add_months(period_end, -1)
    rate = monthly_rate(tna)
    new_balance_dec = _dec(new_balance)
    if prepayment_date <= period_start:
        return _money(new_balance_dec * rate)
    period_days = (period_end - period_start).days
    if period_days <= 0:
        return _money(new_balance_dec * rate)
    days_after = (period_end - prepayment_date).days
    days_before = period_days - days_after
    old_balance_dec = _dec(old_balance)
    return _money(
        rate * (old_balance_dec * days_before + new_balance_dec * days_after) / Decimal(period_days)
    )


def reduce_term_rows(
    rows: list[Row],
    tna: Decimal | int | float | str,
    old_balance: Decimal | int | float | str,
    new_balance: Decimal | int | float | str,
    prepayment_date: date,
) -> dict[str, list[Row]]:
    """Apply a reduce-term advance to a pending schedule.

    The installment amount is the anchor: the first coupon is prorated when
    the advance happens inside its period, then the same payment is applied to
    the lower balance until the debt is cleared. Coupons that are no longer
    needed are returned as ``eliminated``. The last active coupon absorbs the
    final adjustment.
    """
    pending = [_row(item) for item in rows]
    new_balance_dec = _dec(new_balance)
    old_balance_dec = _dec(old_balance)
    if not pending or new_balance_dec <= 0:
        return {"active": [], "eliminated": pending}

    first = pending[0]
    payment = _dec(first["amount"])
    rate = monthly_rate(tna)
    active: list[Row] = []
    start_index = 1

    if prepayment_date >= first["due_date"]:
        # The coupon is already due: keep its amount and interest untouched.
        if new_balance_dec <= _dec(first["capital"]):
            first["capital"] = _money(new_balance_dec)
            first["amount"] = _money(_dec(first["capital"]) + _dec(first["interest"]))
            first["balance"] = _money(0)
            return {"active": [first], "eliminated": pending[1:]}
        first["balance"] = _money(new_balance_dec - _dec(first["capital"]))
        active.append(first)
        balance = _dec(first["balance"])
    else:
        interest = prorated_interest(
            first["due_date"], tna, old_balance_dec, new_balance_dec, prepayment_date
        )
        if new_balance_dec + interest <= payment:
            first["interest"] = interest
            first["capital"] = _money(new_balance_dec)
            first["amount"] = _money(_dec(first["capital"]) + interest)
            first["balance"] = _money(0)
            return {"active": [first], "eliminated": pending[1:]}
        capital = _money(payment - interest)
        if capital <= 0:
            capital = _money(new_balance_dec / Decimal(len(pending)))
        capital = min(capital, new_balance_dec)
        first["interest"] = interest
        first["capital"] = capital
        first["amount"] = _money(_dec(first["capital"]) + interest)
        first["balance"] = _money(new_balance_dec - capital)
        active.append(first)
        balance = _dec(first["balance"])

    remaining = pending[start_index:]
    for index, item in enumerate(remaining):
        if balance <= 0:
            return {"active": active, "eliminated": remaining[index:]}
        interest = _money(balance * rate)
        if balance + interest <= payment:
            if balance <= TWO_PLACES * 5 and active:
                # Absorb residual cents into the previous coupon instead of
                # leaving a tiny extra installment.
                last = active[-1]
                last["amount"] = _money(_dec(last["amount"]) + balance)
                last["capital"] = _money(_dec(last["capital"]) + balance)
                last["balance"] = _money(0)
                return {"active": active, "eliminated": remaining[index:]}
            item["interest"] = interest
            item["capital"] = _money(balance)
            item["amount"] = _money(_dec(item["capital"]) + interest)
            item["balance"] = _money(0)
            active.append(item)
            return {"active": active, "eliminated": remaining[index + 1 :]}
        capital = _money(payment - interest)
        if capital <= 0:
            capital = _money(balance / Decimal(len(remaining) - index))
        capital = min(capital, balance)
        item["interest"] = interest
        item["capital"] = capital
        item["amount"] = _money(_dec(item["capital"]) + interest)
        balance = _money(balance - capital)
        item["balance"] = balance
        active.append(item)

    if balance > 0 and active:
        # Reducing the balance at the same payment cannot need more coupons
        # than the original schedule. This is a rounding safety net.
        last = active[-1]
        last["capital"] = _money(_dec(last["capital"]) + balance)
        last["amount"] = _money(_dec(last["amount"]) + balance)
        last["balance"] = _money(0)
    return {"active": active, "eliminated": []}


def choose_prepayment_strategy(
    rows: list[Row],
    tna: Decimal | int | float | str,
    old_balance: Decimal | int | float | str,
    new_balance: Decimal | int | float | str,
    prepayment_date: date,
) -> str:
    """Choose reduce_term when it annuls at least one full installment."""
    if _dec(new_balance) <= 0 or not rows:
        return "reduce_term"
    result = reduce_term_rows(rows, tna, old_balance, new_balance, prepayment_date)
    active = result["active"]
    if active and len(active) < len(rows):
        return "reduce_term"
    return "reduce_installment"


def recalculate_after_prepayment(
    rows: list[Row],
    tna: Decimal | int | float | str,
    old_balance: Decimal | int | float | str,
    new_balance: Decimal | int | float | str,
    prepayment_date: date,
) -> dict[str, list[Row]]:
    """Recalculate rule B, prorating the first coupon by the advance date.

    The next coupon accrues interest on the old balance until the advance and
    on the reduced balance after it. A coupon that is already due is left
    untouched; the reduced balance then impacts the following coupons.
    """
    pending = [_row(item) for item in rows]
    new_balance_dec = _dec(new_balance)
    old_balance_dec = _dec(old_balance)
    if not pending or new_balance_dec <= 0:
        return {"updated": pending, "canceled": []}

    first = pending[0]
    period_end = first["due_date"]
    period_start = add_months(period_end, -1)

    if prepayment_date >= period_end:
        first_balance = _money(new_balance_dec - _dec(first["capital"]))
        if first_balance < 0:
            first["capital"] = _money(new_balance_dec)
            first["amount"] = _money(_dec(first["capital"]) + _dec(first["interest"]))
            first["balance"] = _money(0)
            return {
                "updated": [first],
                "canceled": [_canceled(item) for item in pending[1:]],
            }
        first["balance"] = _money(first_balance)
        remaining = pending[1:]
        if remaining and first_balance > 0:
            amortization = amortization_rows(first_balance, tna, len(remaining))
            return {
                "updated": [first, *_apply_schedule(remaining, amortization)],
                "canceled": [],
            }
        return {
            "updated": [first],
            "canceled": [_canceled(item) for item in remaining],
        }

    if prepayment_date <= period_start:
        amortization = amortization_rows(new_balance_dec, tna, len(pending))
        return {
            "updated": _apply_schedule(pending, amortization),
            "canceled": [],
        }

    period_days = (period_end - period_start).days
    if period_days <= 0:
        amortization = amortization_rows(new_balance_dec, tna, len(pending))
        return {
            "updated": _apply_schedule(pending, amortization),
            "canceled": [],
        }

    days_after = (period_end - prepayment_date).days
    days_before = period_days - days_after
    rate = monthly_rate(tna)
    interest = _money(
        rate * (old_balance_dec * days_before + new_balance_dec * days_after) / Decimal(period_days)
    )
    new_payment = french_payment(new_balance_dec, tna, len(pending))
    amount = max(new_payment, interest)
    capital = _money(amount - interest)
    if capital > new_balance_dec:
        capital = new_balance_dec
        amount = _money(capital + interest)

    first["amount"] = _money(amount)
    first["capital"] = capital
    first["interest"] = interest
    first["balance"] = _money(new_balance_dec - capital)

    remaining = pending[1:]
    if remaining and first["balance"] > 0:
        amortization = amortization_rows(first["balance"], tna, len(remaining))
        return {
            "updated": [first, *_apply_schedule(remaining, amortization)],
            "canceled": [],
        }
    return {
        "updated": [first],
        "canceled": [_canceled(item) for item in remaining],
    }
