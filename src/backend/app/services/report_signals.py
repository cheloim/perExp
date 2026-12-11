"""Deterministic signals for the monthly report.

The report must not repeat the same story every month. This module compares the
target month with the three previous closed months and emits a small set of
signals: sustained trends, first budget crossings and new recurring charges.
The LLM only phrases these signals; it never decides which ones exist.
"""

from __future__ import annotations

from calendar import monthrange
from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Category, Expense
from app.services.aggregation import ars_amount_expression
from app.services.date_utils import add_months
from app.services.money import format_money

MAX_SIGNALS = 3
MAX_COMPARE = 8


def _month_bounds(month: str) -> tuple[date, date]:
    year, month_number = int(month[:4]), int(month[5:7])
    return date(year, month_number, 1), date(year, month_number, monthrange(year, month_number)[1])


def _category_labels(db: Session, user_ids: list[int]) -> tuple[dict[int, str], dict[str, int]]:
    categories = db.query(Category).filter(Category.user_id.in_(user_ids)).all()
    by_id = {category.id: category for category in categories}
    parent_ids = {category.parent_id for category in categories if category.parent_id}
    if parent_ids:
        for parent in db.query(Category).filter(Category.id.in_(parent_ids)).all():
            by_id[parent.id] = parent

    labels: dict[int, str] = {}
    reverse: dict[str, int] = {}
    for category_id, category in by_id.items():
        name = category.name
        if category.parent_id:
            parent = by_id.get(category.parent_id)
            if parent is not None and parent.user_id == category.user_id:
                name = f"{parent.name} > {category.name}"
        labels[category_id] = name
        reverse.setdefault(name, category_id)
        # Budget items use the plain category name, while report labels may
        # include "Parent > Child". Keep both keys so budget signals match.
        reverse.setdefault(category.name, category_id)
    return labels, reverse


def _trend(current: float, average: float) -> str:
    if average <= 0:
        return "up" if current > 0 else "flat"
    change = (current - average) / average * 100
    if change > 5:
        return "up"
    if change < -5:
        return "down"
    return "flat"


def _streak(values: list[float], *, rising: bool) -> int:
    count = 1
    for index in range(len(values) - 1, 0, -1):
        previous, current = values[index - 1], values[index]
        if (rising and current > previous) or (not rising and current < previous):
            count += 1
        else:
            break
    return count


def _signal(
    kind: str,
    message: str,
    *,
    category: str | None = None,
    amount: float | None = None,
    delta: float | None = None,
    severity: int = 1,
) -> dict:
    return {
        "kind": kind,
        "message": message,
        "category": category,
        "amount": round(amount, 2) if amount is not None else None,
        "delta": round(delta, 2) if delta is not None else None,
        "severity": severity,
    }


def build_signals(
    month: str,
    user_ids: list[int],
    db: Session,
    *,
    budget_items: list[dict] | None = None,
    recurring_expenses: list[dict] | None = None,
) -> dict:
    """Return novelty, signals and the 3-month comparison for ``month``."""
    target_start, target_end = _month_bounds(month)
    baseline_months = [add_months(target_start, -offset).strftime("%Y-%m") for offset in (3, 2, 1)]
    window_start, _ = _month_bounds(baseline_months[0])
    converted = ars_amount_expression(db, user_ids)
    month_key = func.to_char(Expense.date, "YYYY-MM")

    rows = (
        db.query(
            month_key,
            Expense.category_id,
            func.coalesce(func.sum(func.abs(converted)), 0.0),
        )
        .filter(
            Expense.user_id.in_(user_ids),
            Expense.date >= window_start,
            Expense.date <= target_end,
            Expense.is_income.is_(False),
        )
        .group_by(month_key, Expense.category_id)
        .all()
    )

    totals: dict[int, dict[str, float]] = {}
    for month_name, category_id, total in rows:
        totals.setdefault(category_id or 0, {})[month_name] = float(total)

    labels, name_to_id = _category_labels(db, user_ids)
    compare: list[dict] = []
    for category_id, by_month in totals.items():
        current = by_month.get(month, 0.0)
        previous = [by_month.get(name, 0.0) for name in baseline_months]
        average = sum(previous) / 3
        if current <= 0 and average <= 0:
            continue
        delta = current - average
        delta_pct = (delta / average * 100) if average > 0 else (100.0 if current > 0 else 0.0)
        compare.append(
            {
                "category_id": category_id,
                "name": labels.get(category_id, "Sin categoría"),
                "current": round(current, 2),
                "average": round(average, 2),
                "delta": round(delta, 2),
                "delta_pct": round(delta_pct, 1),
                "trend": _trend(current, average),
                "previous": [round(value, 2) for value in previous],
            }
        )

    compare.sort(key=lambda item: item["current"], reverse=True)
    compare = compare[:MAX_COMPARE]

    signals: list[dict] = []
    signalled_categories: set[str] = set()

    # First budget crossing in the 3-month window. The current budget is the
    # reference for the baseline months too; that is the best evidence available
    # without storing budget history.
    for item in budget_items or []:
        budget = float(item.get("budget_amount") or 0)
        percentage = float(item.get("percentage") or 0)
        name = str(item.get("category_name") or "")
        if budget <= 0 or percentage < 80 or not name:
            continue
        category_id = name_to_id.get(name)
        previous = totals.get(category_id or 0, {})
        previous_pcts = [
            (float(previous.get(month_name, 0)) / budget * 100) if budget else 0
            for month_name in baseline_months
        ]
        if percentage >= 100 and all(value < 100 for value in previous_pcts):
            signals.append(
                _signal(
                    "budget_cross_100",
                    f"{name} pasó el presupuesto por primera vez en 3 meses.",
                    category=name,
                    amount=float(item.get("spent") or 0),
                    delta=float(item.get("spent") or 0) - budget,
                    severity=3,
                )
            )
            signalled_categories.add(name)
        elif percentage >= 80 and all(value < 80 for value in previous_pcts):
            signals.append(
                _signal(
                    "budget_cross_80",
                    f"{name} llegó al 80% del presupuesto por primera vez en 3 meses.",
                    category=name,
                    amount=float(item.get("spent") or 0),
                    delta=float(item.get("spent") or 0) - budget * 0.8,
                    severity=2,
                )
            )
            signalled_categories.add(name)

    # New recurring charges: two or more occurrences this month and none in the
    # previous three months. The report task already computes the current list;
    # fall back to a query when it is not provided.
    current_filter = [
        Expense.user_id.in_(user_ids),
        Expense.date >= target_start,
        Expense.date <= target_end,
        Expense.is_income.is_(False),
    ]
    if recurring_expenses is None:
        # Description is encrypted, so grouping by it in SQL would group
        # ciphertexts. Aggregate after loading the month's rows.
        current_rows = (
            db.query(Expense.description, func.abs(converted)).filter(*current_filter).all()
        )
        recurring_map: dict[str, dict[str, float | int]] = {}
        for description, amount in current_rows:
            key = str(description or "").strip()
            if not key:
                continue
            entry = recurring_map.setdefault(key, {"count": 0, "total": 0.0})
            entry["count"] = int(entry["count"]) + 1
            entry["total"] = float(entry["total"]) + abs(float(amount or 0))
        recurring_expenses = [
            {
                "description": description,
                "count": int(entry["count"]),
                "total": float(entry["total"]),
            }
            for description, entry in recurring_map.items()
            if int(entry["count"]) >= 2
        ]

    previous_filter = [
        Expense.user_id.in_(user_ids),
        Expense.date >= window_start,
        Expense.date < target_start,
        Expense.is_income.is_(False),
    ]
    previous_descriptions = {
        str(description).strip().lower()
        for (description,) in db.query(Expense.description).filter(*previous_filter).all()
        if description
    }
    new_recurring = [
        item
        for item in recurring_expenses
        if str(item.get("description") or "").strip().lower() not in previous_descriptions
    ]
    new_recurring.sort(key=lambda item: float(item.get("total") or 0), reverse=True)
    for item in new_recurring[:2]:
        count = max(int(item.get("count") or 1), 1)
        per_charge = float(item.get("total") or 0) / count
        description = str(item.get("description") or "").strip()
        if not description:
            continue
        signals.append(
            _signal(
                "new_recurring",
                f"Apareció {description}: {format_money(per_charge, 'ARS')} por movimiento.",
                category=description,
                amount=per_charge,
                severity=2,
            )
        )

    # Sustained trends and new highs over the 3-month baseline.
    for item in compare:
        name = item["name"]
        if name in signalled_categories:
            continue
        values = [*item["previous"], item["current"]]
        up_streak = _streak(values, rising=True)
        down_streak = _streak(values, rising=False)
        if up_streak >= 3 and item["current"] > 0:
            signals.append(
                _signal(
                    "sustained_up",
                    f"{name} lleva {up_streak} meses seguidos arriba.",
                    category=name,
                    amount=item["current"],
                    delta=item["delta"],
                    severity=2,
                )
            )
            signalled_categories.add(name)
        elif down_streak >= 2:
            signals.append(
                _signal(
                    "sustained_down",
                    f"{name} bajó por {down_streak} meses seguidos.",
                    category=name,
                    amount=item["current"],
                    delta=item["delta"],
                    severity=1,
                )
            )
            signalled_categories.add(name)
        elif item["average"] > 0 and item["current"] > max(item["previous"]) * 1.10:
            signals.append(
                _signal(
                    "new_high",
                    f"{name} subió {item['delta_pct']:.1f}% y es el mayor gasto de los últimos 3 meses.",
                    category=name,
                    amount=item["current"],
                    delta=item["delta"],
                    severity=2,
                )
            )
            signalled_categories.add(name)

    signals.sort(
        key=lambda item: (int(item["severity"]), abs(float(item["delta"] or 0))),
        reverse=True,
    )
    signals = signals[:MAX_SIGNALS]

    novelty = (
        signals[0]
        if signals
        else _signal(
            "quiet",
            "Sin novedades grandes: el mes siguió la tendencia de los últimos 3 meses.",
            severity=0,
        )
    )

    return {
        "month": month,
        "baseline_months": baseline_months,
        "novelty": novelty,
        "signals": signals,
        "compare_3m": compare,
    }
