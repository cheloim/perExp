"""Budget auto-suggestion use case (#569), compared against plan snapshots."""

from calendar import monthrange
from datetime import date, timedelta

from sqlalchemy.orm import Session

from app.models import Category, Expense
from app.services import budget_plan
from app.services.access import scoped_user_ids_for
from app.services.budget_spending import converted_spending


def build_suggestions(db: Session, user_id: int, month: str | None = None) -> dict:
    """Analyze last 3 months and suggest budgets based on spending patterns."""
    month_norm = budget_plan.parse_month(month)
    plan = budget_plan.get_reference_plan(db, user_id, month_norm)
    currency = plan.currency if plan is not None else "ARS"
    states = budget_plan.build_category_snapshots(db, user_id, plan)

    today = date.today()
    uid_list = scoped_user_ids_for(user_id, db)
    categories = db.query(Category).filter(Category.user_id == user_id).all()
    suggestions = []

    for cat in categories:
        # Skip parent categories
        if db.query(Category).filter(Category.parent_id == cat.id).first():
            continue

        cat_ids = [int(cat.id)]
        children = db.query(Category).filter(Category.parent_id == cat.id).all()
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
                    Expense.is_income == False,  # noqa: E712
                )
                .all()
            )
            monthly_totals.append(converted_spending(rows, db, currency))

        avg_monthly = sum(monthly_totals) / len(monthly_totals) if monthly_totals else 0

        if avg_monthly > 0:
            suggested = round(avg_monthly * 0.9, -2)
            if suggested <= 0:
                continue

            state = states.get(int(cat.id))
            has_budget = bool(state and state.amount is not None and state.amount > 0)

            suggestions.append(
                {
                    "category_id": cat.id,
                    "category_name": cat.name,
                    "category_color": cat.color,
                    "avg_monthly": round(avg_monthly, 2),
                    "months_with_data": sum(1 for t in monthly_totals if t > 0),
                    "suggested": suggested,
                    "currency": currency,
                    "has_budget": has_budget,
                    "current_budget": state.amount if has_budget and state else None,
                }
            )

    suggestions.sort(key=lambda x: x["avg_monthly"], reverse=True)
    return {"suggestions": suggestions[:15]}
