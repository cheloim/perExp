"""Budget vs actual summary use case (#569), backed by monthly snapshots."""

from sqlalchemy.orm import Session

from app.schemas import BudgetSummaryResponse
from app.services import budget_plan
from app.services.access import scoped_user_ids_for
from app.services.budget_spending import build_category_spending_cache


def build_summary(db: Session, user_id: int, month: str | None = None) -> BudgetSummaryResponse:
    """Budget vs actual spending summary for a month using its snapshot."""
    month_norm = budget_plan.parse_month(month)
    plan = budget_plan.get_reference_plan(db, user_id, month_norm)
    currency = plan.currency if plan is not None else "ARS"
    uid_list = scoped_user_ids_for(user_id, db)

    states = budget_plan.build_category_snapshots(db, user_id, plan)
    all_categories = [state.category for state in states.values()]
    cache = build_category_spending_cache(
        db,
        all_categories,
        uid_list,
        int(month_norm[:4]),
        int(month_norm[5:7]),
        currency,
    )
    categories = budget_plan.build_category_items(
        db, user_id, month_norm, plan, currency, uid_list, states, cache=cache
    )

    group_rows = budget_plan.plan_group_rows(db, plan)
    envelope_budget = 0.0
    for name in budget_plan.EXPENSE_GROUPS:
        row = group_rows.get(name)
        envelope_budget += float(row.amount or 0) if row is not None else 0.0

    group_spending = budget_plan.group_spending_for_snapshot(
        db, user_id, month_norm, plan, uid_list, currency, states, cache=cache
    )
    total_spent = sum(group_spending.values())
    total_percentage = total_spent / envelope_budget if envelope_budget > 0 else 0.0

    fx_rate, fx_date, fx_source = budget_plan._fx_fields(db, currency)
    return BudgetSummaryResponse(
        month=month_norm,
        currency=currency,
        fx_rate=fx_rate,
        fx_rate_date=fx_date,
        fx_rate_source=fx_source,
        total_budget=round(envelope_budget, 2),
        total_spent=round(total_spent, 2),
        total_percentage=round(total_percentage, 4),
        categories=categories,
        trend_6m=budget_plan.build_trend_6m(db, uid_list, currency),
    )
