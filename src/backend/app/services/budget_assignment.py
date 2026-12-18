"""Category-to-macro-group assignment for budgets (#569)."""

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import BudgetPlan, BudgetPlanCategory, BudgetPlanGroup, Category
from app.services import budget_plan

NECESIDADES_KEYWORDS = [
    "alimentación",
    "alimentos",
    "supermercado",
    "almacén",
    "verdulería",
    "transporte",
    "combustible",
    "nafta",
    "taxi",
    "uber",
    "subte",
    "colectivo",
    "salud",
    "farmacia",
    "médico",
    "médicos",
    "hospital",
    "obra social",
    "hogar",
    "alquiler",
    "expensas",
    "servicios",
    "luz",
    "gas",
    "agua",
    "internet",
    "celular",
    "teléfono",
    "impuestos",
    "seguros",
    "monotributo",
]

GUSTOS_KEYWORDS = [
    "entretenimiento",
    "cine",
    "teatro",
    "concierto",
    "streaming",
    "netflix",
    "spotify",
    "disney",
    "hbo",
    "ropa",
    "indumentaria",
    "calzado",
    "café",
    "cafetería",
    "bar",
    "restaurante",
    "resto",
    "comida",
    "gimnasio",
    "deporte",
    "fitness",
    "suscripciones",
    "revistas",
    "viajes",
    "hotel",
    "aerolínea",
    "turismo",
    "mascotas",
    "vacaciones",
]

AHORRO_KEYWORDS = [
    "inversiones",
    "inversión",
    "ahorro",
    "plazo fijo",
    "fci",
    "bonos",
    "acciones",
    "dólar",
    "crypto",
]

ENVELOPE_TOLERANCE = 0.01


def auto_assign_budget_group(category_name: str) -> str:
    """Auto-assign a category to necesidades/gustos by name keywords.

    Savings-like names are no longer assigned to the 20% umbrella: the new
    model measures 20% only with manual assignments and loan prepayments.
    """
    lower = category_name.lower()
    for kw in NECESIDADES_KEYWORDS:
        if kw in lower:
            return "necesidades"
    for kw in GUSTOS_KEYWORDS:
        if kw in lower:
            return "gustos"
    for kw in AHORRO_KEYWORDS:
        if kw in lower:
            return "gustos"
    return "necesidades"  # default


def _envelope_amount(db: Session, plan: BudgetPlan, group_name: str) -> float:
    group = (
        db.query(BudgetPlanGroup)
        .filter(BudgetPlanGroup.plan_id == plan.id, BudgetPlanGroup.name == group_name)
        .first()
    )
    return float(group.amount or 0) if group is not None else 0.0


def _validate_group_total(
    db: Session,
    plan: BudgetPlan,
    group_name: str,
    total: float,
) -> None:
    if group_name not in budget_plan.EXPENSE_GROUPS:
        return
    envelope = _envelope_amount(db, plan, group_name)
    if total > envelope + ENVELOPE_TOLERANCE + 1e-9:
        excess = round(total - envelope, 2)
        display = budget_plan.DISPLAY_NAMES[group_name]
        raise HTTPException(
            400,
            f"El sobre de {display} se excede en {excess:.2f}: "
            f"asignado {total:.2f} > sobre {envelope:.2f}",
        )


def assign_category_group(db: Session, category_id: int, user_id: int, group_name: str) -> dict:
    """Assign a category to necesidades/gustos in the current snapshot."""
    if group_name not in budget_plan.EXPENSE_GROUPS:
        raise HTTPException(400, "Invalid group name. Must be: necesidades, gustos")

    cat = db.query(Category).filter(Category.id == category_id, Category.user_id == user_id).first()
    if not cat:
        raise HTTPException(404, "Category not found")

    plan = budget_plan.ensure_current_plan_for_edit(db, user_id)
    row = (
        db.query(BudgetPlanCategory)
        .filter(
            BudgetPlanCategory.plan_id == plan.id,
            BudgetPlanCategory.category_id == cat.id,
        )
        .first()
    )
    if row is None:
        raise HTTPException(409, "No se pudo preparar el plan del mes actual")

    if row.group_name != group_name:
        if row.amount is not None and row.is_active:
            other_total = sum(
                float(other.amount or 0)
                for other in db.query(BudgetPlanCategory)
                .filter(
                    BudgetPlanCategory.plan_id == plan.id,
                    BudgetPlanCategory.group_name == group_name,
                    BudgetPlanCategory.is_active == True,  # noqa: E712
                    BudgetPlanCategory.amount.isnot(None),
                    BudgetPlanCategory.id != row.id,
                )
                .all()
            )
            _validate_group_total(db, plan, group_name, other_total + float(row.amount or 0))
        row.group_name = group_name
    cat.budget_group = group_name
    db.commit()
    return {"ok": True, "category_id": category_id, "budget_group": group_name}


def auto_assign_all_categories(db: Session, user_id: int) -> dict:
    """Auto-assign every category in the current snapshot by name keywords."""
    categories = db.query(Category).filter(Category.user_id == user_id).all()
    plan = budget_plan.ensure_current_plan_for_edit(db, user_id)
    rows = {
        int(row.category_id): row
        for row in db.query(BudgetPlanCategory).filter(BudgetPlanCategory.plan_id == plan.id).all()
    }

    new_groups: dict[int, str] = {}
    for cat in categories:
        new_groups[int(cat.id)] = auto_assign_budget_group(cat.name or "")

    totals = {name: 0.0 for name in budget_plan.EXPENSE_GROUPS}
    for cat in categories:
        row = rows.get(int(cat.id))
        if row is None or row.amount is None or not row.is_active:
            continue
        group_name = new_groups[int(cat.id)]
        if group_name in totals:
            totals[group_name] += float(row.amount or 0)
    for group_name, total in totals.items():
        _validate_group_total(db, plan, group_name, total)

    updated = 0
    for cat in categories:
        new_group = new_groups[int(cat.id)]
        row = rows.get(int(cat.id))
        if row is not None:
            row.group_name = new_group
        if cat.budget_group != new_group:
            updated += 1
        cat.budget_group = new_group

    db.commit()
    return {"ok": True, "updated": updated, "total": len(categories)}
