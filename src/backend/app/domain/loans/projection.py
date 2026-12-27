"""Pure projection series helpers (contractual points and point collapsing)."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from app.domain.loans._decimal import _dec, _money
from app.domain.loans.payloads import payload_as_of, payload_rows

__all__ = ["point", "collapse_points", "contractual_series"]

ZERO = Decimal("0")


def point(
    day: date,
    balance: Decimal | int | float | str,
    installment: int | None = None,
) -> dict:
    return {
        "date": day,
        "balance": float(_money(balance)),
        "installment": installment,
    }


def collapse_points(points: list[dict]) -> list[dict]:
    ordered = sorted(points, key=lambda point: point["date"])
    collapsed: list[dict] = []
    for point in ordered:
        if collapsed and collapsed[-1]["date"] == point["date"]:
            collapsed[-1] = point
        else:
            collapsed.append(point)
    return collapsed


def contractual_series(payload: dict, today: date) -> dict:
    rows = payload_rows(payload)
    # ``created_at`` is UTC while business dates are local; near midnight a
    # snapshot can carry tomorrow's date. Never start a line in the future.
    as_of = min(payload_as_of(payload), today)
    start_balance = _dec(payload["balance"])
    points = [point(as_of, start_balance, int(payload["paid_installments"]))]
    for row in rows:
        if row["due_date"] < as_of:
            continue
        points.append(point(row["due_date"], row["balance"], row["number"]))

    remaining_rows = [row for row in rows if row["due_date"] >= today]
    total_interest = sum((row["interest"] for row in rows), ZERO)
    remaining_interest = sum((row["interest"] for row in remaining_rows), ZERO)
    end_date = rows[-1]["due_date"] if rows else as_of
    return {
        "points": points,
        "end_date": end_date,
        "payment": float(rows[0]["amount"]) if rows else 0.0,
        "total_interest": float(_money(total_interest)),
        "remaining_interest": float(_money(remaining_interest)),
        "remaining_installments": len(remaining_rows),
        "final_installment_amount": float(rows[-1]["amount"]) if rows else None,
    }
