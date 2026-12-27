"""Budget group compatibility endpoints backed by monthly plan snapshots (#569)."""

import math

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import BudgetPlan, BudgetPlanGroup
from app.schemas import (
    BudgetGroupCategory,
    BudgetGroupCreate,
    BudgetGroupResponse,
    BudgetGroupUpdate,
)
from app.services import budget_plan
from app.services.access import scoped_user_ids_for
from app.services.budget_spending import (
    CategorySpendingCache,
    build_category_spending_cache,
)

ENVELOPE_TOLERANCE = 0.01


def _build_spending_context(
    db: Session,
    user_id: int,
    plan: BudgetPlan,
    month: str,
    uid_list: list[int],
    states: dict[int, budget_plan.CategorySnapshotState],
) -> tuple[CategorySpendingCache, dict[str, float]]:
    categories = [state.category for state in states.values()]
    cache = build_category_spending_cache(
        db,
        categories,
        uid_list,
        int(month[:4]),
        int(month[5:7]),
        plan.currency,
    )
    group_spendings = budget_plan.group_spending_for_snapshot(
        db, user_id, month, plan, uid_list, plan.currency, states, cache=cache
    )
    return cache, group_spendings


def _group_response(
    db: Session,
    user_id: int,
    group: BudgetPlanGroup,
    plan: BudgetPlan,
    month: str,
    uid_list: list[int],
    group_rows: dict[str, BudgetPlanGroup],
    states: dict[int, budget_plan.CategorySnapshotState],
    savings_assigned: float,
    cache: CategorySpendingCache | None = None,
    group_spendings: dict[str, float] | None = None,
) -> BudgetGroupResponse:
    if cache is None or group_spendings is None:
        computed_cache, computed_spendings = _build_spending_context(
            db, user_id, plan, month, uid_list, states
        )
        if cache is None:
            cache = computed_cache
        if group_spendings is None:
            group_spendings = computed_spendings
    assert cache is not None and group_spendings is not None
    committed = 0.0
    cat_items: list[BudgetGroupCategory] = []
    for state in states.values():
        if state.group_name != group.name:
            continue
        budgeted = state.amount or 0.0
        committed += budgeted
        category_id = int(state.category.id) if state.category.id is not None else 0
        stats = cache.stats.get(category_id)
        spent = stats.spent_month if stats else 0.0
        cat_items.append(
            BudgetGroupCategory(
                category_id=category_id,
                category_name=state.category.name or "",
                category_color=state.category.color or "",
                budgeted=round(budgeted, 2),
                spent=round(spent, 2),
            )
        )

    if group.name == "ahorro":
        spent = savings_assigned
    else:
        spent = group_spendings.get(group.name, 0.0)

    amounts = {
        name: float(row.amount or 0) if row is not None else 0.0
        for name, row in ((n, group_rows.get(n)) for n in budget_plan.GROUP_NAMES)
    }
    total_amounts = sum(amounts.values())

    return BudgetGroupResponse(
        id=group.id,
        name=group.name,
        display_name=group.display_name,
        percentage=budget_plan.group_percentage(float(group.amount or 0), total_amounts),
        amount=round(float(group.amount or 0), 2),
        currency=plan.currency,
        spent=round(spent, 2),
        committed=round(committed, 2),
        available=round(float(group.amount or 0) - committed, 2),
        alert_thresholds=None,
        categories=cat_items,
        is_active=group.is_active,
    )


def _list_groups_for_plan(
    db: Session,
    user_id: int,
    plan: BudgetPlan,
    month: str,
    uid_list: list[int],
) -> list[BudgetGroupResponse]:
    group_rows = budget_plan.plan_group_rows(db, plan)
    states = budget_plan.build_category_snapshots(db, user_id, plan)
    cutoff = budget_plan.get_cutoff_month(db, user_id)
    savings = budget_plan.build_savings_summary(db, user_id, month, plan, cutoff)
    cache, group_spendings = _build_spending_context(db, user_id, plan, month, uid_list, states)
    result: list[BudgetGroupResponse] = []
    for name in budget_plan.GROUP_NAMES:
        group = group_rows.get(name)
        if group is None:
            continue
        result.append(
            _group_response(
                db,
                user_id,
                group,
                plan,
                month,
                uid_list,
                group_rows,
                states,
                savings.assigned,
                cache=cache,
                group_spendings=group_spendings,
            )
        )
    return result


def list_groups(db: Session, user_id: int, month: str | None = None) -> list[BudgetGroupResponse]:
    """List the three snapshot groups with computed fields for a month."""
    month_norm = budget_plan.parse_month(month)
    plan = budget_plan.get_reference_plan(db, user_id, month_norm)
    if plan is None:
        return []
    uid_list = scoped_user_ids_for(user_id, db)
    return _list_groups_for_plan(db, user_id, plan, month_norm, uid_list)


def create_group(db: Session, user_id: int, data: BudgetGroupCreate) -> BudgetGroupResponse:
    """Legacy create-group shim over the current month snapshot."""
    if data.name not in budget_plan.GROUP_NAMES:
        raise HTTPException(400, "Invalid group name. Must be: necesidades, gustos, ahorro")
    if not math.isfinite(data.amount) or data.amount < 0:
        raise HTTPException(400, "El monto del grupo debe ser un número finito mayor o igual a 0")
    plan = budget_plan.ensure_current_plan_for_edit(db, user_id, data.currency)
    if data.currency != plan.currency:
        raise HTTPException(400, "Los presupuestos y los grupos deben usar la misma moneda")
    existing = (
        db.query(BudgetPlanGroup)
        .filter(BudgetPlanGroup.plan_id == plan.id, BudgetPlanGroup.name == data.name)
        .first()
    )
    if existing is not None:
        raise HTTPException(400, "Budget group already exists")

    group = BudgetPlanGroup(
        plan_id=plan.id,
        name=data.name,
        display_name=data.display_name,
        amount=float(data.amount),
        is_active=True,
    )
    db.add(group)
    db.commit()
    db.refresh(group)

    uid_list = scoped_user_ids_for(user_id, db)
    group_rows = budget_plan.plan_group_rows(db, plan)
    states = budget_plan.build_category_snapshots(db, user_id, plan)
    cutoff = budget_plan.get_cutoff_month(db, user_id)
    savings = budget_plan.build_savings_summary(
        db, user_id, budget_plan.current_month(), plan, cutoff
    )
    cache, group_spendings = _build_spending_context(
        db, user_id, plan, budget_plan.current_month(), uid_list, states
    )
    return _group_response(
        db,
        user_id,
        group,
        plan,
        budget_plan.current_month(),
        uid_list,
        group_rows,
        states,
        savings.assigned,
        cache=cache,
        group_spendings=group_spendings,
    )


def _validate_group_amount_change(
    db: Session, plan: BudgetPlan, group: BudgetPlanGroup, amount: float
) -> None:
    if group.name not in budget_plan.EXPENSE_GROUPS:
        return
    committed = sum(
        float(row.amount or 0)
        for row in db.query(budget_plan.BudgetPlanCategory)
        .filter(
            budget_plan.BudgetPlanCategory.plan_id == plan.id,
            budget_plan.BudgetPlanCategory.group_name == group.name,
            budget_plan.BudgetPlanCategory.is_active == True,  # noqa: E712
            budget_plan.BudgetPlanCategory.amount.isnot(None),
        )
        .all()
    )
    if committed > amount + ENVELOPE_TOLERANCE + 1e-9:
        excess = round(committed - amount, 2)
        display = budget_plan.DISPLAY_NAMES[group.name]
        raise HTTPException(
            400,
            f"El sobre de {display} se excede en {excess:.2f}: "
            f"asignado {committed:.2f} > sobre {amount:.2f}",
        )


def update_group(
    db: Session, group_id: int, user_id: int, data: BudgetGroupUpdate
) -> BudgetGroupResponse:
    """Legacy update-group shim over the current month snapshot."""
    group = (
        db.query(BudgetPlanGroup)
        .join(BudgetPlan, BudgetPlan.id == BudgetPlanGroup.plan_id)
        .filter(BudgetPlanGroup.id == group_id, BudgetPlan.user_id == user_id)
        .first()
    )
    if group is None:
        raise HTTPException(404, "Budget group not found")
    plan = db.query(BudgetPlan).filter(BudgetPlan.id == group.plan_id).first()
    if plan is None:
        raise HTTPException(404, "Budget group not found")
    if plan.month != budget_plan.current_month():
        raise HTTPException(409, "Solo se puede editar el plan del mes actual")
    if not budget_plan.is_editable(db, user_id, plan.month):
        raise HTTPException(409, "El plan del mes actual no se puede editar")
    if data.currency is not None and data.currency != plan.currency:
        raise HTTPException(400, "Los presupuestos y los grupos deben usar la misma moneda")

    if data.amount is not None:
        if not math.isfinite(data.amount) or data.amount < 0:
            raise HTTPException(
                400, "El monto del grupo debe ser un número finito mayor o igual a 0"
            )
        _validate_group_amount_change(db, plan, group, float(data.amount))

    if data.display_name is not None:
        group.display_name = data.display_name
    if data.amount is not None:
        group.amount = float(data.amount)
    if data.is_active is not None:
        group.is_active = bool(data.is_active)
    db.commit()
    db.refresh(group)

    uid_list = scoped_user_ids_for(user_id, db)
    group_rows = budget_plan.plan_group_rows(db, plan)
    states = budget_plan.build_category_snapshots(db, user_id, plan)
    cutoff = budget_plan.get_cutoff_month(db, user_id)
    savings = budget_plan.build_savings_summary(db, user_id, plan.month, plan, cutoff)
    cache, group_spendings = _build_spending_context(
        db, user_id, plan, plan.month, uid_list, states
    )
    return _group_response(
        db,
        user_id,
        group,
        plan,
        plan.month,
        uid_list,
        group_rows,
        states,
        savings.assigned,
        cache=cache,
        group_spendings=group_spendings,
    )


def init_default_groups(
    db: Session, user_id: int, monthly_income: float | None = None
) -> list[BudgetGroupResponse]:
    """Ensure the current month plan exists (income is deprecated/ignored)."""
    del monthly_income
    plan = budget_plan.ensure_current_plan_for_edit(db, user_id)
    db.commit()
    current = budget_plan.current_month()
    uid_list = scoped_user_ids_for(user_id, db)
    return _list_groups_for_plan(db, user_id, plan, current, uid_list)


def group_response(
    db: Session,
    user_id: int,
    group: BudgetPlanGroup,
    plan: BudgetPlan,
    month: str | None = None,
    uid_list: list[int] | None = None,
) -> BudgetGroupResponse:
    """Public helper for one snapshot group response."""
    month_norm = budget_plan.parse_month(month or plan.month)
    uid = uid_list if uid_list is not None else scoped_user_ids_for(user_id, db)
    group_rows = budget_plan.plan_group_rows(db, plan)
    states = budget_plan.build_category_snapshots(db, user_id, plan)
    cutoff = budget_plan.get_cutoff_month(db, user_id)
    savings = budget_plan.build_savings_summary(db, user_id, month_norm, plan, cutoff)
    cache, group_spendings = _build_spending_context(db, user_id, plan, month_norm, uid, states)
    return _group_response(
        db,
        user_id,
        group,
        plan,
        month_norm,
        uid,
        group_rows,
        states,
        savings.assigned,
        cache=cache,
        group_spendings=group_spendings,
    )
