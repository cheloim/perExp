"""Legacy budget CRUD shims over the current month plan snapshot (#569)."""

import math

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import BudgetPlan, BudgetPlanCategory, BudgetPlanGroup, Category
from app.schemas import BudgetCreate, BudgetResponse, BudgetUpdate
from app.services import budget_plan
from app.services.budget_levels import (
    DEFAULT_ALERT_LEVELS,
    levels_from_db,
    levels_to_db,
    normalize_levels,
)

ENVELOPE_TOLERANCE = 0.01


def budget_response(
    row: BudgetPlanCategory, category: Category | None, currency: str
) -> BudgetResponse:
    return BudgetResponse(
        id=row.id,
        category_id=row.category_id,
        category_name=category.name if category else "",
        category_color=category.color if category else "",
        amount=float(row.amount or 0),
        currency=currency,
        alert_threshold=float(row.alert_threshold or 0.80),
        alert_thresholds=levels_from_db(row.alert_thresholds, row.alert_threshold or 0.80),
        rollover=bool(row.rollover),
        is_active=bool(row.is_active),
    )


def _category_for_user(db: Session, user_id: int, category_id: int) -> Category:
    cat = db.query(Category).filter(Category.id == category_id, Category.user_id == user_id).first()
    if cat is None:
        raise HTTPException(404, "Category not found")
    return cat


def _validate_envelope(
    db: Session,
    plan: BudgetPlan,
    group_name: str,
    row_id: int | None,
    new_amount: float,
) -> None:
    if group_name not in budget_plan.EXPENSE_GROUPS:
        return
    group = (
        db.query(BudgetPlanGroup)
        .filter(BudgetPlanGroup.plan_id == plan.id, BudgetPlanGroup.name == group_name)
        .first()
    )
    envelope = float(group.amount or 0) if group is not None else 0.0
    query = db.query(BudgetPlanCategory).filter(
        BudgetPlanCategory.plan_id == plan.id,
        BudgetPlanCategory.group_name == group_name,
        BudgetPlanCategory.is_active == True,  # noqa: E712
        BudgetPlanCategory.amount.isnot(None),
    )
    if row_id is not None:
        query = query.filter(BudgetPlanCategory.id != row_id)
    committed = sum(float(row.amount or 0) for row in query.all())
    total = committed + new_amount
    if total > envelope + ENVELOPE_TOLERANCE + 1e-9:
        excess = round(total - envelope, 2)
        display = budget_plan.DISPLAY_NAMES.get(group_name, group_name)
        raise HTTPException(
            400,
            f"El sobre de {display} se excede en {excess:.2f}: "
            f"asignado {total:.2f} > sobre {envelope:.2f}",
        )


def _require_editable_current_plan(plan: BudgetPlan, db: Session, user_id: int) -> None:
    current = budget_plan.current_month()
    if plan.month < current:
        raise HTTPException(409, "Los meses pasados son de solo lectura")
    if plan.month != current:
        raise HTTPException(409, "Solo se puede editar el plan del mes actual")
    if not budget_plan.is_editable(db, user_id, plan.month):
        raise HTTPException(409, "El plan del mes actual no se puede editar")


def list_budgets(db: Session, user_id: int) -> list[BudgetResponse]:
    """List active budgets from the snapshot referenced by the current month."""
    month = budget_plan.current_month()
    plan = budget_plan.get_reference_plan(db, user_id, month)
    if plan is None:
        return []
    rows = (
        db.query(BudgetPlanCategory)
        .filter(
            BudgetPlanCategory.plan_id == plan.id,
            BudgetPlanCategory.amount.isnot(None),
            BudgetPlanCategory.is_active == True,  # noqa: E712
        )
        .order_by(BudgetPlanCategory.id.asc())
        .all()
    )
    cat_ids = {int(row.category_id) for row in rows}
    categories = (
        {int(cat.id): cat for cat in db.query(Category).filter(Category.id.in_(cat_ids)).all()}
        if cat_ids
        else {}
    )
    return [
        budget_response(row, categories.get(int(row.category_id)), plan.currency)
        for row in rows
        if float(row.amount or 0) > 0
    ]


def create_budget(db: Session, user_id: int, data: BudgetCreate) -> BudgetResponse:
    """Create or update a category budget in the current month snapshot."""
    cat = _category_for_user(db, user_id, data.category_id)
    if not math.isfinite(data.amount) or data.amount <= 0:
        raise HTTPException(400, "El monto del presupuesto debe ser mayor a 0")

    plan = budget_plan.ensure_current_plan_for_edit(db, user_id, data.currency)
    if data.currency != plan.currency:
        raise HTTPException(
            400,
            "Todos los presupuestos deben usar la misma moneda. "
            "Cambiá los existentes antes de usar otra.",
        )

    row = (
        db.query(BudgetPlanCategory)
        .filter(
            BudgetPlanCategory.plan_id == plan.id,
            BudgetPlanCategory.category_id == cat.id,
        )
        .first()
    )
    if row is None:
        row = BudgetPlanCategory(
            plan_id=plan.id,
            category_id=cat.id,
            group_name=budget_plan.map_category_group(cat.budget_group),
            amount=None,
            alert_threshold=0.80,
            alert_thresholds=None,
            rollover=False,
            is_active=True,
        )
        db.add(row)
        db.flush()

    had_budget = row.amount is not None and bool(row.is_active)
    _validate_envelope(
        db, plan, row.group_name, int(row.id) if row.id is not None else None, float(data.amount)
    )

    levels = normalize_levels(data.alert_thresholds)
    if levels is not None:
        row.alert_thresholds = levels_to_db(levels)
        row.alert_threshold = float(levels[0])
    elif "alert_threshold" in data.model_fields_set:
        row.alert_threshold = float(data.alert_threshold)
        if not had_budget:
            row.alert_thresholds = None
    elif not had_budget:
        row.alert_thresholds = levels_to_db(list(DEFAULT_ALERT_LEVELS))
        row.alert_threshold = float(DEFAULT_ALERT_LEVELS[0])

    row.amount = float(data.amount)
    row.rollover = bool(data.rollover)
    row.is_active = True
    db.commit()
    db.refresh(row)
    return budget_response(row, cat, plan.currency)


def update_budget(db: Session, budget_id: int, user_id: int, data: BudgetUpdate) -> BudgetResponse:
    """Update a budget row from the current month snapshot."""
    row = (
        db.query(BudgetPlanCategory)
        .join(BudgetPlan, BudgetPlan.id == BudgetPlanCategory.plan_id)
        .filter(
            BudgetPlanCategory.id == budget_id,
            BudgetPlan.user_id == user_id,
        )
        .first()
    )
    if row is None or row.amount is None:
        raise HTTPException(404, "Budget not found")
    plan = db.query(BudgetPlan).filter(BudgetPlan.id == row.plan_id).first()
    if plan is None:
        raise HTTPException(404, "Budget not found")
    _require_editable_current_plan(plan, db, user_id)

    if data.currency is not None and data.currency != plan.currency:
        raise HTTPException(
            400,
            "Todos los presupuestos deben usar la misma moneda. "
            "Cambiá los existentes antes de usar otra.",
        )

    new_amount = float(row.amount)
    if data.amount is not None:
        if not math.isfinite(data.amount) or data.amount <= 0:
            raise HTTPException(400, "El monto del presupuesto debe ser mayor a 0")
        new_amount = float(data.amount)

    new_active = bool(data.is_active) if data.is_active is not None else bool(row.is_active)
    if new_active:
        _validate_envelope(db, plan, row.group_name, int(row.id), new_amount)

    if data.alert_threshold is not None:
        row.alert_threshold = float(data.alert_threshold)
    levels = normalize_levels(data.alert_thresholds)
    if levels is not None:
        row.alert_thresholds = levels_to_db(levels)
        row.alert_threshold = float(levels[0])
    if data.rollover is not None:
        row.rollover = bool(data.rollover)
    if data.is_active is not None:
        row.is_active = bool(data.is_active)
    row.amount = new_amount

    db.commit()
    db.refresh(row)
    cat = db.query(Category).filter(Category.id == row.category_id).first()
    return budget_response(row, cat, plan.currency)


def delete_budget(db: Session, budget_id: int, user_id: int) -> dict:
    """Clear the category budget while keeping its snapshot row frozen."""
    row = (
        db.query(BudgetPlanCategory)
        .join(BudgetPlan, BudgetPlan.id == BudgetPlanCategory.plan_id)
        .filter(
            BudgetPlanCategory.id == budget_id,
            BudgetPlan.user_id == user_id,
        )
        .first()
    )
    if row is None or row.amount is None:
        raise HTTPException(404, "Budget not found")
    plan = db.query(BudgetPlan).filter(BudgetPlan.id == row.plan_id).first()
    if plan is None:
        raise HTTPException(404, "Budget not found")
    _require_editable_current_plan(plan, db, user_id)
    row.amount = None
    db.commit()
    return {"ok": True}
