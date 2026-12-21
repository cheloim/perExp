"""Pure monthly report metrics and comparisons."""

from __future__ import annotations

__all__ = [
    "build_velocity_data",
    "build_weekend_data",
    "category_change",
    "percent_change",
    "savings_rate",
    "trend_label",
]


def savings_rate(total_income: float, total_expenses: float) -> float:
    """Savings rate percentage, or 0.0 when there is no income."""
    if total_income > 0:
        return ((total_income - total_expenses) / total_income) * 100
    return 0.0


def percent_change(current: float, previous: float) -> float:
    """Month-over-month percentage change, or 0.0 without a previous amount."""
    if previous > 0:
        return ((current - previous) / previous) * 100
    return 0.0


def category_change(current: float, previous: float) -> float:
    """Category change with a new category treated as +100 percent."""
    if previous > 0:
        return ((current - previous) / previous) * 100
    if current > 0:
        return 100.0
    return 0.0


def trend_label(change_pct: float) -> str:
    """Classify a percentage change beyond the +/-5 percent band."""
    if change_pct > 5:
        return "up"
    if change_pct < -5:
        return "down"
    return "stable"


def build_velocity_data(
    total_expenses: float,
    days_in_month: int,
    previous_total: float,
    previous_days: int,
) -> dict:
    """Daily spending velocity for the month and the previous month."""
    daily_avg = total_expenses / max(days_in_month, 1)
    prev_daily_avg = previous_total / max(previous_days, 1) if previous_total > 0 else 0
    return {
        "current_daily": round(daily_avg, 2),
        "previous_daily": round(prev_daily_avg, 2),
    }


def build_weekend_data(total_expenses: float, weekend_total: float) -> dict:
    """Weekend vs weekday spending split."""
    weekday_total = total_expenses - weekend_total
    return {
        "weekend": round(weekend_total, 2),
        "weekday": round(weekday_total, 2),
    }
