"""Pure row reductions and summaries for monthly reports."""

from __future__ import annotations

from .formatting import scheduled_amount_ars
from .metrics import category_change, percent_change, trend_label

__all__ = [
    "build_budget_section",
    "build_category_comparison",
    "build_category_trends",
    "build_daily_pattern",
    "build_future_installments",
    "build_recurring_subscription_summary",
    "build_top_expenses",
    "build_trend_history",
]

_DAY_NAMES = ["Lun", "Mar", "Mie", "Jue", "Vie", "Sab", "Dom"]


def build_category_comparison(
    categories: list[dict],
    previous_by_name: dict[str, float],
) -> list[dict]:
    """Compare the top 8 categories against the previous month."""
    comparison = []
    for category in categories[:8]:
        previous = previous_by_name.get(category["name"], 0.0)
        change_pct = percent_change(category["total"], previous)
        comparison.append(
            {
                "name": category["name"],
                "total": category["total"],
                "previous": round(previous, 2),
                "change_pct": round(change_pct, 1),
            }
        )
    return comparison


def build_category_trends(
    categories: list[dict],
    previous_by_name: dict[str, float],
) -> list[dict]:
    """Build category trends sorted by absolute percentage change."""
    trends = []
    for category in categories:
        name = category["name"]
        current = float(category["total"])
        previous = float(previous_by_name.get(name, 0))
        change_pct = category_change(current, previous)
        trends.append(
            {
                "name": name,
                "current": round(current, 2),
                "previous": round(previous, 2),
                "change_pct": round(change_pct, 1),
                "trend": trend_label(change_pct),
            }
        )
    trends.sort(key=lambda item: abs(item["change_pct"]), reverse=True)
    return trends


def build_daily_pattern(day_totals: list[float]) -> list[dict]:
    """Format seven Monday-first daily totals for the report."""
    return [{"day": _DAY_NAMES[d], "total": round(day_totals[d], 2)} for d in range(7)]


def build_trend_history(month_keys: list[str], trend_totals: dict[str, dict]) -> list[dict]:
    """Build the 6-month income/expense history in the given month order."""
    history = []
    for month_key in month_keys:
        values = trend_totals.get(month_key, {"expenses": 0.0, "income": 0.0})
        history.append(
            {
                "month": month_key,
                "expenses": round(values["expenses"], 2),
                "income": round(values["income"], 2),
            }
        )
    return history


def build_top_expenses(rows: list[dict], limit: int = 5) -> list[dict]:
    """Select and format the largest individual expenses of the month."""
    selected = sorted(rows, key=lambda row: abs(row["amount"]), reverse=True)[:limit]
    return [
        {
            "date": row["date"].strftime("%d/%m"),
            "description": (row.get("description") or "")[:40],
            "amount": abs(row["amount"]),
            "currency": row["currency"],
            "category": row["category"],
        }
        for row in selected
    ]


def build_future_installments(
    scheduled_rows: list[dict],
    fallback_rate: float | None = None,
) -> dict:
    """Aggregate pending scheduled expenses into report-ready future rows."""
    all_items = []
    by_month: dict[str, dict] = {}
    for row in scheduled_rows:
        scheduled_date = row["date"]
        amount = scheduled_amount_ars(
            row["amount"],
            row.get("currency"),
            fallback_rate,
        )
        all_items.append(
            {
                "date": scheduled_date.strftime("%d/%m/%Y"),
                "description": (row.get("description") or "")[:40],
                "amount": amount,
                "currency": "ARS",
            }
        )
        month_key = scheduled_date.strftime("%Y-%m")
        entry = by_month.setdefault(
            month_key,
            {"month": month_key, "total": 0.0, "count": 0},
        )
        entry["total"] += amount
        entry["count"] += 1
    return {
        "all": all_items,
        "upcoming": all_items[:20],
        "by_month": sorted(by_month.values(), key=lambda item: item["month"]),
        "count": len(all_items),
        "total": round(sum(item["amount"] for item in all_items), 2),
    }


def build_budget_section(rows: list[dict]) -> dict:
    """Build budget item status rows and their totals summary."""
    budget_items = []
    total_budget = 0.0
    total_spent = 0.0
    for row in rows:
        if not row.get("has_budget"):
            continue
        budget_amount = float(row.get("budget_amount") or 0)
        spent = float(row.get("spent_amount") or 0)
        pct = round((spent / budget_amount * 100) if budget_amount > 0 else 0, 1)
        status = "exceeded" if pct >= 100 else "warning" if pct >= 80 else "ok"
        budget_items.append(
            {
                "category_name": row["category_name"],
                "budget_amount": budget_amount,
                "spent": spent,
                "percentage": pct,
                "status": status,
                "avg_monthly": row.get("avg_monthly"),
            }
        )
        total_budget += budget_amount
        total_spent += spent
    budget_summary = {
        "total_budget": total_budget,
        "total_spent": total_spent,
        "total_percentage": round(
            (total_spent / total_budget * 100) if total_budget > 0 else 0,
            1,
        ),
    }
    return {"budgets": budget_items, "budget_summary": budget_summary}


def build_recurring_subscription_summary(entries: list[dict]) -> dict:
    """Group linked recurring expenses by description for the report."""
    summary: dict[str, dict] = {}
    for entry in entries:
        key = (entry.get("description") or "").strip()
        if key not in summary:
            summary[key] = {"description": key, "amount": 0.0}
        summary[key]["amount"] += abs(float(entry["amount"]))
    items = sorted(summary.values(), key=lambda item: item["amount"], reverse=True)
    return {
        "items": items,
        "count": len(items),
        "total": sum(item["amount"] for item in items),
    }
