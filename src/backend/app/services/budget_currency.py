"""Currency invariants shared by budgets and their macro groups (#569)."""

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Budget, BudgetGroup, BudgetPlan


def _plan_currency(db: Session, user_id: int) -> str | None:
    plan = (
        db.query(BudgetPlan)
        .filter(BudgetPlan.user_id == user_id)
        .order_by(BudgetPlan.month.desc())
        .first()
    )
    return plan.currency if plan is not None else None


def assert_single_budget_currency(
    db: Session, user_id: int, currency: str, exclude_budget_id: int | None = None
) -> None:
    plan_currency = _plan_currency(db, user_id)
    if plan_currency is not None:
        if plan_currency != currency:
            raise HTTPException(
                400,
                "Todos los presupuestos deben usar la misma moneda. "
                "Cambiá los existentes antes de usar otra.",
            )
        return
    query = db.query(Budget.currency).filter(Budget.user_id == user_id, Budget.is_active == True)  # noqa: E712
    if exclude_budget_id is not None:
        query = query.filter(Budget.id != exclude_budget_id)
    other = query.first()
    if other and other[0] != currency:
        raise HTTPException(
            400,
            "Todos los presupuestos deben usar la misma moneda. "
            "Cambiá los existentes antes de usar otra.",
        )
    group_currency = (
        db.query(BudgetGroup.currency)
        .filter(BudgetGroup.user_id == user_id, BudgetGroup.is_active == True)  # noqa: E712
        .scalar()
    )
    if group_currency and group_currency != currency:
        raise HTTPException(400, "Los presupuestos y los grupos deben usar la misma moneda")


def assert_single_group_currency(
    db: Session, user_id: int, currency: str, exclude_group_id: int | None = None
) -> None:
    plan_currency = _plan_currency(db, user_id)
    if plan_currency is not None:
        if plan_currency != currency:
            raise HTTPException(400, "Todos los grupos de presupuesto deben usar la misma moneda.")
        return
    query = db.query(BudgetGroup.currency).filter(
        BudgetGroup.user_id == user_id,
        BudgetGroup.is_active == True,  # noqa: E712
    )
    if exclude_group_id is not None:
        query = query.filter(BudgetGroup.id != exclude_group_id)
    other = query.first()
    if other and other[0] != currency:
        raise HTTPException(400, "Todos los grupos de presupuesto deben usar la misma moneda.")


def assert_group_matches_budget_currency(db: Session, user_id: int, currency: str) -> None:
    plan_currency = _plan_currency(db, user_id)
    if plan_currency is not None:
        if plan_currency != currency:
            raise HTTPException(400, "El grupo y los presupuestos deben usar la misma moneda")
        return
    budget_currency = (
        db.query(Budget.currency)
        .filter(Budget.user_id == user_id, Budget.is_active == True)  # noqa: E712
        .scalar()
    )
    if budget_currency and budget_currency != currency:
        raise HTTPException(400, "El grupo y los presupuestos deben usar la misma moneda")
