"""Monthly budget plan snapshots, 20% savings tracking and overview reads.

The plan is stored as one snapshot per user and month. Reads never mutate a
snapshot; a missing month resolves against the latest snapshot at or before it
(or the cutoff snapshot for months before the first plan) and virtualizes
categories created after the snapshot. Writes materialize a snapshot by
copy-forward, enforce the envelope rule atomically and freeze past months.
"""

from __future__ import annotations

import math
from calendar import monthrange
from dataclasses import dataclass
from datetime import date

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import (
    Budget,
    BudgetGroup,
    BudgetPlan,
    BudgetPlanCategory,
    BudgetPlanGroup,
    BudgetSavingsAssignment,
    Category,
    Expense,
    Loan,
    LoanPrepayment,
    UvaRate,
)
from app.schemas import (
    BudgetOverviewGroup,
    BudgetOverviewResponse,
    BudgetOverviewTotals,
    BudgetPlanUpdate,
    BudgetSavingsAssignmentCreate,
    BudgetSavingsAssignmentUpdate,
    BudgetSavingsPrepayment,
    BudgetSavingsSubgroup,
    BudgetSavingsSummary,
    BudgetSummaryItem,
    BudgetTrendPoint,
)
from app.schemas import (
    BudgetSavingsAssignment as BudgetSavingsAssignmentSchema,
)
from app.services.access import scoped_user_ids_for
from app.services.aggregation import fallback_rate as resolve_fallback_rate
from app.services.budget_levels import (
    DEFAULT_ALERT_LEVELS,
    levels_from_db,
    levels_to_db,
    normalize_levels,
)
from app.services.budget_spending import (
    CategorySpendingCache,
    build_category_spending_cache,
    converted_spending,
)

GROUP_NAMES = ("necesidades", "gustos", "ahorro")
EXPENSE_GROUPS = ("necesidades", "gustos")
DISPLAY_NAMES = {
    "necesidades": "Necesidades",
    "gustos": "Gustos",
    "ahorro": "Ahorro",
}
SAVINGS_LABELS = {"ahorro", "inversion"}
ENVELOPE_TOLERANCE = 0.01


def current_month() -> str:
    return date.today().strftime("%Y-%m")


def parse_month(month: str | None) -> str:
    """Normalize and validate a ``YYYY-MM`` month (defaults to current)."""
    if month is None:
        return current_month()
    if not isinstance(month, str) or len(month) != 7 or month[4] != "-":
        raise HTTPException(400, "Mes inválido. Usá el formato YYYY-MM.")
    try:
        parsed = date.fromisoformat(f"{month}-01")
    except ValueError as exc:
        raise HTTPException(400, "Mes inválido. Usá el formato YYYY-MM.") from exc
    if parsed.strftime("%Y-%m") != month:
        raise HTTPException(400, "Mes inválido. Usá el formato YYYY-MM.")
    return month


def month_start(month: str) -> date:
    year, mon = int(month[:4]), int(month[5:7])
    return date(year, mon, 1)


def month_end(month: str) -> date:
    year, mon = int(month[:4]), int(month[5:7])
    return date(year, mon, monthrange(year, mon)[1])


def map_category_group(raw: str | None) -> str:
    """Map a category default group to the two expense envelopes."""
    if raw == "gustos":
        return "gustos"
    if raw == "ahorro":
        return "gustos"
    if raw == "necesidades":
        return "necesidades"
    return "necesidades"


def get_cutoff_month(db: Session, user_id: int) -> str | None:
    value = db.query(func.min(BudgetPlan.month)).filter(BudgetPlan.user_id == user_id).scalar()
    return str(value) if value else None


def get_exact_plan(db: Session, user_id: int, month: str) -> BudgetPlan | None:
    return (
        db.query(BudgetPlan)
        .filter(BudgetPlan.user_id == user_id, BudgetPlan.month == month)
        .first()
    )


def get_reference_plan(db: Session, user_id: int, month: str) -> BudgetPlan | None:
    """Snapshot used to read/list month.

    Reads never create rows: before the cutoff it resolves to the cutoff
    snapshot (read-only); after it resolves to the latest snapshot <= month.
    """
    cutoff = get_cutoff_month(db, user_id)
    if cutoff is None:
        return None
    if month < cutoff:
        return get_exact_plan(db, user_id, cutoff)
    return (
        db.query(BudgetPlan)
        .filter(BudgetPlan.user_id == user_id, BudgetPlan.month <= month)
        .order_by(BudgetPlan.month.desc())
        .first()
    )


def is_editable(db: Session, user_id: int, month: str) -> bool:
    if month < current_month():
        return False
    cutoff = get_cutoff_month(db, user_id)
    return cutoff is None or month >= cutoff


def legacy_currency_for(db: Session, user_id: int) -> str | None:
    """Currency declared by legacy groups/budgets, if any."""
    group_currency = (
        db.query(BudgetGroup.currency)
        .filter(BudgetGroup.user_id == user_id, BudgetGroup.is_active == True)  # noqa: E712
        .order_by(BudgetGroup.id.asc())
        .scalar()
    )
    if group_currency:
        return str(group_currency)
    budget_currency = (
        db.query(Budget.currency)
        .filter(Budget.user_id == user_id, Budget.is_active == True)  # noqa: E712
        .order_by(Budget.id.asc())
        .scalar()
    )
    if budget_currency:
        return str(budget_currency)
    return None


@dataclass
class CategorySnapshotState:
    category: Category
    group_name: str
    amount: float | None
    alert_threshold: float
    alert_thresholds: str | None
    rollover: bool
    is_active: bool
    row: BudgetPlanCategory | None


def build_category_snapshots(
    db: Session, user_id: int, plan: BudgetPlan | None
) -> dict[int, CategorySnapshotState]:
    """Read-only view of every current category for a snapshot plan.

    Categories created after the snapshot are virtualized with their current
    default group and no budget, without writing anything.
    """
    categories = db.query(Category).filter(Category.user_id == user_id).all()
    rows: dict[int, BudgetPlanCategory] = {}
    if plan is not None:
        plan_rows = db.query(BudgetPlanCategory).filter(BudgetPlanCategory.plan_id == plan.id).all()
        rows = {int(row.category_id): row for row in plan_rows}

    states: dict[int, CategorySnapshotState] = {}
    for cat in categories:
        row = rows.get(int(cat.id))
        if row is not None:
            effective_amount = (
                float(row.amount)
                if row.amount is not None and float(row.amount) > 0 and row.is_active
                else None
            )
            states[int(cat.id)] = CategorySnapshotState(
                category=cat,
                group_name=map_category_group(row.group_name),
                amount=effective_amount,
                alert_threshold=float(row.alert_threshold or 0.80),
                alert_thresholds=row.alert_thresholds,
                rollover=bool(row.rollover),
                is_active=bool(row.is_active),
                row=row,
            )
        else:
            states[int(cat.id)] = CategorySnapshotState(
                category=cat,
                group_name=map_category_group(cat.budget_group),
                amount=None,
                alert_threshold=0.80,
                alert_thresholds=None,
                rollover=False,
                is_active=True,
                row=None,
            )
    return states


def plan_group_rows(db: Session, plan: BudgetPlan | None) -> dict[str, BudgetPlanGroup]:
    if plan is None:
        return {}
    rows = db.query(BudgetPlanGroup).filter(BudgetPlanGroup.plan_id == plan.id).all()
    return {str(row.name): row for row in rows}


def group_percentage(amount: float, total_amounts: float) -> float:
    if total_amounts <= 0:
        return 0.0
    return round(amount / total_amounts * 100, 2)


def _spending_for_category_ids(
    db: Session,
    category_ids: list[int],
    year: int,
    month: int,
    uid_list: list[int],
    currency: str,
) -> float:
    if not category_ids:
        return 0.0
    start = date(year, month, 1)
    end = date(year, month, monthrange(year, month)[1])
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
            Expense.category_id.in_(category_ids),
            Expense.date >= start,
            Expense.date <= end,
            Expense.is_income == False,  # noqa: E712
        )
        .all()
    )
    return converted_spending(rows, db, currency)


def group_spending_for_snapshot(
    db: Session,
    user_id: int,
    month: str,
    plan: BudgetPlan | None,
    uid_list: list[int],
    currency: str,
    states: dict[int, CategorySnapshotState] | None = None,
    cache: CategorySpendingCache | None = None,
) -> dict[str, float]:
    """Spending per expense envelope using the snapshot category groups."""
    states = states if states is not None else build_category_snapshots(db, user_id, plan)
    result = {"necesidades": 0.0, "gustos": 0.0}
    year, mon = int(month[:4]), int(month[5:7])
    for group_name in EXPENSE_GROUPS:
        cat_ids = [cat_id for cat_id, state in states.items() if state.group_name == group_name]
        if cache is not None:
            spent = cache.spent_for_ids(db, cat_ids, currency)
        else:
            spent = _spending_for_category_ids(db, cat_ids, year, mon, uid_list, currency)
        result[group_name] = round(spent, 2)
    return result


def build_trend_6m(db: Session, uid_list: list[int], currency: str) -> list[BudgetTrendPoint]:
    """6-month spending trend ending at the current month (same as legacy)."""
    today = date.today()
    base_idx = today.year * 12 + today.month - 1
    trend_months = []
    for i in range(5, -1, -1):
        idx = base_idx - i
        trend_months.append((idx // 12, idx % 12 + 1))
    trend_start = date(trend_months[0][0], trend_months[0][1], 1)
    recent = (
        db.query(Expense)
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.date >= trend_start,
            Expense.date <= today,
            Expense.is_income == False,  # noqa: E712
        )
        .with_entities(
            Expense.date,
            Expense.amount,
            Expense.currency,
            Expense.fx_rate,
            Expense.fx_rate_date,
            Expense.fx_rate_source,
        )
        .all()
    )
    trend_rows: dict[tuple[int, int], list] = {}
    for exp_date, amount, row_currency, fx_rate, fx_date, fx_source in recent:
        key = (exp_date.year, exp_date.month)
        trend_rows.setdefault(key, []).append((amount, row_currency, fx_rate, fx_date, fx_source))
    trend_totals = {key: converted_spending(rows, db, currency) for key, rows in trend_rows.items()}
    return [
        BudgetTrendPoint(month=f"{yy}-{mm:02d}", total=round(trend_totals.get((yy, mm), 0.0), 2))
        for yy, mm in trend_months
    ]


def _status_for_budget(spent: float, budget: float, warning_level: float = 0.8) -> str:
    if budget <= 0:
        return "no_budget"
    ratio = spent / budget
    if ratio >= 1.0:
        return "exceeded"
    if ratio >= warning_level:
        return "warning"
    return "ok"


def build_category_items(
    db: Session,
    user_id: int,
    month: str,
    plan: BudgetPlan | None,
    currency: str,
    uid_list: list[int],
    states: dict[int, CategorySnapshotState] | None = None,
    cache: CategorySpendingCache | None = None,
) -> list[BudgetSummaryItem]:
    """Parent/child summary items using snapshot group and budget."""
    states = states if states is not None else build_category_snapshots(db, user_id, plan)
    year, mon = int(month[:4]), int(month[5:7])

    all_cats = [state.category for state in states.values()]
    if cache is None:
        cache = build_category_spending_cache(db, all_cats, uid_list, year, mon, currency)
    parent_map: dict[int, list[Category]] = {}
    for cat in all_cats:
        if cat.parent_id:
            parent_map.setdefault(int(cat.parent_id), []).append(cat)
    parent_cats = [cat for cat in all_cats if not cat.parent_id]

    summary: list[BudgetSummaryItem] = []
    processed: set[int] = set()
    for parent in parent_cats:
        if parent.id in processed:
            continue
        parent_state = states.get(int(parent.id))
        parent_budget = parent_state.amount if parent_state else None
        parent_budget_amount = parent_budget or 0.0
        parent_stats = cache.stats.get(int(parent.id))
        parent_spent = parent_stats.spent_month if parent_stats else 0.0
        parent_levels = (
            levels_from_db(parent_state.alert_thresholds, parent_state.alert_threshold)
            if parent_state
            else [0.8]
        )
        warning_level = parent_levels[0] if parent_levels else 0.8

        children_items: list[BudgetSummaryItem] = []
        if parent_state is not None:
            for child in parent_map.get(int(parent.id), []):
                if child.id in processed:
                    continue
                child_state = states.get(int(child.id))
                child_budget = child_state.amount if child_state else None
                child_budget_amount = child_budget or 0.0
                child_stats = cache.stats.get(int(child.id))
                child_has_expenses = bool(child_stats and child_stats.has_any_expenses)
                if child_budget_amount > 0 or child_has_expenses:
                    child_spent = child_stats.spent_month if child_stats else 0.0
                    child_levels = (
                        levels_from_db(child_state.alert_thresholds, child_state.alert_threshold)
                        if child_state
                        else [0.8]
                    )
                    child_warning = child_levels[0] if child_levels else 0.8
                    child_pct = child_spent / child_budget_amount if child_budget_amount > 0 else 0
                    children_items.append(
                        BudgetSummaryItem(
                            category_id=child.id,
                            category_name=child.name or "",
                            category_color=child.color or "",
                            budget_group=child_state.group_name if child_state else "necesidades",
                            currency=currency,
                            budget_amount=round(child_budget_amount, 2),
                            spent_amount=round(child_spent, 2),
                            avg_monthly=round(child_stats.avg_monthly if child_stats else 0.0, 2),
                            months_with_data=(child_stats.months_with_data if child_stats else 0),
                            percentage=round(child_pct, 4),
                            status=_status_for_budget(
                                child_spent, child_budget_amount, child_warning
                            ),
                            has_budget=child_budget_amount > 0,
                            alert_thresholds=child_levels,
                        )
                    )
                    processed.add(int(child.id))

        parent_pct = parent_spent / parent_budget_amount if parent_budget_amount > 0 else 0
        summary.append(
            BudgetSummaryItem(
                category_id=parent.id,
                category_name=parent.name or "",
                category_color=parent.color or "",
                budget_group=parent_state.group_name if parent_state else "necesidades",
                currency=currency,
                budget_amount=round(parent_budget_amount, 2),
                spent_amount=round(parent_spent, 2),
                avg_monthly=round(parent_stats.avg_monthly if parent_stats else 0.0, 2),
                months_with_data=parent_stats.months_with_data if parent_stats else 0,
                percentage=round(parent_pct, 4),
                status=_status_for_budget(parent_spent, parent_budget_amount, warning_level),
                has_budget=parent_budget_amount > 0,
                alert_thresholds=parent_levels,
                children=children_items,
            )
        )
        processed.add(int(parent.id))

    return summary


def _fx_rate_value(db: Session) -> float | None:
    fallback = resolve_fallback_rate(db)
    if fallback and fallback.get("rate"):
        return float(fallback["rate"])
    return None


def _convert_amount(amount: float, source: str, target: str, fx_rate: float | None) -> float | None:
    source = (source or "ARS").upper()
    target = (target or "ARS").upper()
    if source == target:
        return amount
    if source == "ARS" and target == "USD":
        return amount / fx_rate if fx_rate else None
    if source == "USD" and target == "ARS":
        return amount * fx_rate if fx_rate else None
    return amount


def _fixture_currency_for_month(db: Session, user_id: int, date_value: date) -> str:
    month = date_value.strftime("%Y-%m")
    plan = get_reference_plan(db, user_id, month)
    if plan is not None:
        return plan.currency
    return "ARS"


def _prepayment_ars_amount(db: Session, prepayment: LoanPrepayment, loan: Loan) -> float | None:
    if prepayment.amount_ars is not None:
        return float(prepayment.amount_ars)
    amount = float(prepayment.amount)
    if loan.unit == "UVA":
        if prepayment.uva_value is not None:
            return amount * float(prepayment.uva_value)
        rate = (
            db.query(UvaRate)
            .filter(UvaRate.date <= prepayment.date)
            .order_by(UvaRate.date.desc())
            .first()
        )
        if rate is None:
            return None
        return amount * float(rate.value)
    return amount


def build_savings_summary(
    db: Session,
    user_id: int,
    month: str,
    plan: BudgetPlan | None,
    cutoff_month: str | None,
) -> BudgetSavingsSummary:
    """Monthly and accumulated 20% summary for the selected month."""
    if plan is None or cutoff_month is None:
        return BudgetSavingsSummary(
            target=0,
            assigned=0,
            percentage=0,
            remaining=0,
            met=False,
            ahorro_inversion=BudgetSavingsSubgroup(),
            adelantos=BudgetSavingsSubgroup(),
            accumulated=0,
            cutoff_month=None,
            manual_assignments=[],
            prepayments=[],
        )

    target_currency = plan.currency or "ARS"
    fx_rate = _fx_rate_value(db) if target_currency == "USD" else None
    start = month_start(month)
    end = month_end(month)
    cutoff_start = month_start(cutoff_month)

    groups = plan_group_rows(db, plan)
    ahorro_row = groups.get("ahorro")
    target = float(ahorro_row.amount or 0) if ahorro_row is not None else 0.0

    # Manual assignments: personal scope, from the cutoff through month end.
    accumulated_manual_rows: list[BudgetSavingsAssignment] = []
    if end >= cutoff_start:
        accumulated_manual_rows = (
            db.query(BudgetSavingsAssignment)
            .filter(
                BudgetSavingsAssignment.user_id == user_id,
                BudgetSavingsAssignment.date >= cutoff_start,
                BudgetSavingsAssignment.date <= end,
            )
            .order_by(BudgetSavingsAssignment.date.asc(), BudgetSavingsAssignment.id.asc())
            .all()
        )

    monthly_start = max(start, cutoff_start)
    manual_month_rows = [item for item in accumulated_manual_rows if item.date >= monthly_start]

    manual_month_sum = 0.0
    manual_accumulated_sum = 0.0
    for item in accumulated_manual_rows:
        converted = _convert_amount(
            float(item.amount), item.currency or "ARS", target_currency, fx_rate
        )
        if converted is not None:
            manual_accumulated_sum += converted
            if item.date >= monthly_start:
                manual_month_sum += converted

    # Loan prepayments: family-visible scope, read-only.
    scope_ids = scoped_user_ids_for(user_id, db)
    prepayment_rows: list[tuple[LoanPrepayment, Loan]] = []
    if end >= cutoff_start:
        prepayment_rows = (
            db.query(LoanPrepayment, Loan)
            .join(Loan, Loan.id == LoanPrepayment.loan_id)
            .filter(
                Loan.user_id.in_(scope_ids),
                LoanPrepayment.date >= cutoff_start,
                LoanPrepayment.date <= end,
            )
            .order_by(LoanPrepayment.date.asc(), LoanPrepayment.id.asc())
            .all()
        )

    prepayment_month_sum = 0.0
    prepayment_accumulated_sum = 0.0
    prepayments_out: list[BudgetSavingsPrepayment] = []
    for prepayment, loan in prepayment_rows:
        ars_amount = _prepayment_ars_amount(db, prepayment, loan)
        if ars_amount is None:
            continue
        converted = _convert_amount(ars_amount, "ARS", target_currency, fx_rate)
        if converted is None:
            continue
        value = round(converted, 2)
        prepayment_accumulated_sum += converted
        if prepayment.date >= monthly_start:
            prepayment_month_sum += converted
            prepayments_out.append(
                BudgetSavingsPrepayment(
                    id=prepayment.id,
                    loan_id=loan.id,
                    date=prepayment.date.isoformat(),
                    amount=value,
                    loan_label=loan.entity or "",
                )
            )

    manual_out: list[BudgetSavingsAssignmentSchema] = []
    for item in manual_month_rows:
        converted = _convert_amount(
            float(item.amount), item.currency or "ARS", target_currency, fx_rate
        )
        if converted is None:
            manual_out.append(
                BudgetSavingsAssignmentSchema(
                    id=item.id,
                    date=item.date.isoformat(),
                    amount=round(float(item.amount), 2),
                    currency=item.currency or "ARS",
                    label=item.label,
                    note=item.note or "",
                )
            )
        else:
            manual_out.append(
                BudgetSavingsAssignmentSchema(
                    id=item.id,
                    date=item.date.isoformat(),
                    amount=round(converted, 2),
                    currency=target_currency,
                    label=item.label,
                    note=item.note or "",
                )
            )

    assigned = round(manual_month_sum + prepayment_month_sum, 2)
    accumulated_manual = round(manual_accumulated_sum, 2)
    accumulated_prepayments = round(prepayment_accumulated_sum, 2)
    percentage = round(assigned / target, 4) if target > 0 else 0.0

    return BudgetSavingsSummary(
        target=round(target, 2),
        assigned=assigned,
        percentage=percentage,
        remaining=round(target - assigned, 2),
        met=bool(target > 0 and assigned >= target),
        ahorro_inversion=BudgetSavingsSubgroup(
            assigned=round(manual_month_sum, 2), accumulated=accumulated_manual
        ),
        adelantos=BudgetSavingsSubgroup(
            assigned=round(prepayment_month_sum, 2), accumulated=accumulated_prepayments
        ),
        accumulated=round(accumulated_manual + accumulated_prepayments, 2),
        cutoff_month=cutoff_month,
        manual_assignments=manual_out,
        prepayments=prepayments_out,
    )


def _fx_fields(db: Session, currency: str) -> tuple[float | None, str | None, str | None]:
    if currency != "USD":
        return None, None, None
    fallback = resolve_fallback_rate(db)
    if not fallback or not fallback.get("rate"):
        return None, None, None
    return (
        float(fallback["rate"]),
        str(fallback.get("date")) if fallback.get("date") else None,
        str(fallback.get("source")) if fallback.get("source") else None,
    )


def build_overview(db: Session, user_id: int, month: str | None = None) -> BudgetOverviewResponse:
    """Everything the main budget screen and 20% panel need for a month."""
    month_norm = parse_month(month)
    cutoff_month = get_cutoff_month(db, user_id)
    plan = get_reference_plan(db, user_id, month_norm)
    has_plan = plan is not None
    currency = plan.currency if plan else "ARS"
    uid_list = scoped_user_ids_for(user_id, db)

    states = build_category_snapshots(db, user_id, plan)
    all_categories = [state.category for state in states.values()]
    cache = build_category_spending_cache(
        db,
        all_categories,
        uid_list,
        int(month_norm[:4]),
        int(month_norm[5:7]),
        currency,
    )
    categories = build_category_items(
        db, user_id, month_norm, plan, currency, uid_list, states, cache=cache
    )
    savings = build_savings_summary(db, user_id, month_norm, plan, cutoff_month)

    group_rows = plan_group_rows(db, plan)
    group_spending = group_spending_for_snapshot(
        db, user_id, month_norm, plan, uid_list, currency, states, cache=cache
    )

    amounts: dict[str, float] = {}
    display_names: dict[str, str] = {}
    for name in GROUP_NAMES:
        row = group_rows.get(name)
        amounts[name] = round(float(row.amount or 0), 2) if row is not None else 0.0
        display_names[name] = (
            row.display_name if row is not None and row.display_name else DISPLAY_NAMES[name]
        )
    total_amounts = sum(amounts.values())

    groups_out: list[BudgetOverviewGroup] = []
    for name in GROUP_NAMES:
        amount = amounts[name]
        if name == "ahorro":
            budgeted = 0.0
            spent = savings.assigned
            unassigned = 0.0
        else:
            budgeted = round(
                sum(state.amount or 0.0 for state in states.values() if state.group_name == name),
                2,
            )
            spent = round(group_spending.get(name, 0.0), 2)
            unassigned = round(amount - budgeted, 2)
        groups_out.append(
            BudgetOverviewGroup(
                name=name,
                display_name=display_names[name],
                amount=amount,
                percentage=group_percentage(amount, total_amounts),
                spent=round(spent, 2),
                status=_status_for_budget(spent, amount),
                budgeted_categories=budgeted,
                unassigned=unassigned,
            )
        )

    expense_budget = round(amounts["necesidades"] + amounts["gustos"], 2)
    expense_spent = round(
        group_spending.get("necesidades", 0.0) + group_spending.get("gustos", 0.0), 2
    )
    totals = BudgetOverviewTotals(
        expense_budget=expense_budget,
        expense_spent=expense_spent,
        expense_percentage=(
            round(expense_spent / expense_budget, 4) if expense_budget > 0 else 0.0
        ),
        expense_remaining=round(expense_budget - expense_spent, 2),
    )

    fx_rate, fx_date, fx_source = _fx_fields(db, currency)
    return BudgetOverviewResponse(
        month=month_norm,
        currency=currency,
        has_plan=has_plan,
        editable=is_editable(db, user_id, month_norm),
        cutoff_month=cutoff_month,
        fx_rate=fx_rate,
        fx_rate_date=fx_date,
        fx_rate_source=fx_source,
        totals=totals,
        groups=groups_out,
        savings=savings,
        categories=categories,
        trend_6m=build_trend_6m(db, uid_list, currency),
    )


def _validate_group_amount(name: str, value: float | None) -> float:
    if value is None or not isinstance(value, (int, float)) or not math.isfinite(value):
        raise HTTPException(
            400, f"El monto del grupo {DISPLAY_NAMES[name]} debe ser un número finito"
        )
    if value < 0:
        raise HTTPException(400, f"El monto del grupo {DISPLAY_NAMES[name]} no puede ser negativo")
    return float(value)


def _validate_category_amount(value: float | None) -> float | None:
    if value is None:
        return None
    if not isinstance(value, (int, float)) or not math.isfinite(value) or value <= 0:
        raise HTTPException(400, "El monto del presupuesto debe ser un número finito mayor a 0")
    return float(value)


def _validate_envelopes(
    group_amounts: dict[str, float],
    category_state: dict[int, dict],
) -> None:
    for name in EXPENSE_GROUPS:
        total = sum(
            float(item["amount"] or 0.0)
            for item in category_state.values()
            if item["group_name"] == name and item["is_active"]
        )
        envelope = float(group_amounts.get(name, 0.0))
        if total > envelope + ENVELOPE_TOLERANCE + 1e-9:
            excess = round(total - envelope, 2)
            display = DISPLAY_NAMES[name]
            raise HTTPException(
                400,
                f"El sobre de {display} se excede en {excess:.2f}: "
                f"asignado {total:.2f} > sobre {envelope:.2f}",
            )


def _create_empty_snapshot(
    db: Session,
    user_id: int,
    month: str,
    currency: str,
    reference: BudgetPlan | None = None,
) -> BudgetPlan:
    """Materialize a snapshot copying the reference or starting empty."""
    plan = BudgetPlan(user_id=user_id, month=month, currency=currency)
    db.add(plan)
    db.flush()

    ref_groups = plan_group_rows(db, reference) if reference is not None else {}
    for name in GROUP_NAMES:
        ref = ref_groups.get(name)
        if ref is not None:
            db.add(
                BudgetPlanGroup(
                    plan_id=plan.id,
                    name=name,
                    display_name=ref.display_name or DISPLAY_NAMES[name],
                    amount=float(ref.amount or 0),
                    is_active=bool(ref.is_active),
                )
            )
        else:
            db.add(
                BudgetPlanGroup(
                    plan_id=plan.id,
                    name=name,
                    display_name=DISPLAY_NAMES[name],
                    amount=0,
                    is_active=True,
                )
            )

    current_cats = db.query(Category).filter(Category.user_id == user_id).all()
    current_ids = {int(cat.id) for cat in current_cats}
    copied_ids: set[int] = set()
    if reference is not None:
        ref_rows = (
            db.query(BudgetPlanCategory).filter(BudgetPlanCategory.plan_id == reference.id).all()
        )
        for row in ref_rows:
            if int(row.category_id) not in current_ids:
                continue
            db.add(
                BudgetPlanCategory(
                    plan_id=plan.id,
                    category_id=row.category_id,
                    group_name=map_category_group(row.group_name),
                    amount=row.amount,
                    alert_threshold=row.alert_threshold,
                    alert_thresholds=row.alert_thresholds,
                    rollover=bool(row.rollover),
                    is_active=bool(row.is_active),
                )
            )
            copied_ids.add(int(row.category_id))

    for cat in current_cats:
        if int(cat.id) in copied_ids:
            continue
        db.add(
            BudgetPlanCategory(
                plan_id=plan.id,
                category_id=cat.id,
                group_name=map_category_group(cat.budget_group),
                amount=None,
                alert_threshold=0.80,
                alert_thresholds=None,
                rollover=False,
                is_active=True,
            )
        )
    db.flush()
    return plan


def ensure_current_plan_for_edit(
    db: Session, user_id: int, currency: str | None = None
) -> BudgetPlan:
    """Return/create the current month snapshot for a legacy mutation.

    Does not commit; the caller owns the transaction.
    """
    month = current_month()
    if not is_editable(db, user_id, month):
        raise HTTPException(409, "El plan del mes actual no se puede editar")
    exact = get_exact_plan(db, user_id, month)
    if exact is not None:
        ensure_missing_category_rows(db, exact, user_id)
        return exact
    cutoff = get_cutoff_month(db, user_id)
    reference = get_reference_plan(db, user_id, month) if cutoff is not None else None
    plan_currency = (
        reference.currency
        if reference is not None
        else (currency or legacy_currency_for(db, user_id) or "ARS")
    )
    return _create_empty_snapshot(db, user_id, month, plan_currency, reference)


def ensure_missing_category_rows(db: Session, plan: BudgetPlan, user_id: int) -> None:
    """Add snapshot rows for categories created after the snapshot."""
    existing_ids = {
        int(row.category_id)
        for row in db.query(BudgetPlanCategory).filter(BudgetPlanCategory.plan_id == plan.id).all()
    }
    current_cats = db.query(Category).filter(Category.user_id == user_id).all()
    for cat in current_cats:
        if int(cat.id) in existing_ids:
            continue
        db.add(
            BudgetPlanCategory(
                plan_id=plan.id,
                category_id=cat.id,
                group_name=map_category_group(cat.budget_group),
                amount=None,
                alert_threshold=0.80,
                alert_thresholds=None,
                rollover=False,
                is_active=True,
            )
        )
    db.flush()


def update_plan(db: Session, user_id: int, data: BudgetPlanUpdate) -> BudgetOverviewResponse:
    """Atomically edit the plan snapshot of an editable month."""
    month = parse_month(data.month)
    cutoff = get_cutoff_month(db, user_id)
    if month < current_month():
        raise HTTPException(409, "Los meses pasados son de solo lectura")
    if cutoff is not None and month < cutoff:
        raise HTTPException(409, "Los meses anteriores al estreno son de solo lectura")
    if cutoff is None and month != current_month():
        raise HTTPException(409, "Primero armá el plan del mes actual antes de crear meses futuros")

    plan = get_exact_plan(db, user_id, month)
    reference = plan if plan is not None else get_reference_plan(db, user_id, month)

    current_cats = db.query(Category).filter(Category.user_id == user_id).all()
    cat_by_id = {int(cat.id): cat for cat in current_cats}

    base_rows: dict[int, BudgetPlanCategory] = {}
    if plan is not None:
        base_rows = {
            int(row.category_id): row
            for row in db.query(BudgetPlanCategory)
            .filter(BudgetPlanCategory.plan_id == plan.id)
            .all()
        }
    elif reference is not None:
        base_rows = {
            int(row.category_id): row
            for row in db.query(BudgetPlanCategory)
            .filter(BudgetPlanCategory.plan_id == reference.id)
            .all()
            if int(row.category_id) in cat_by_id
        }

    # Build the final in-memory state before touching the session.
    group_amounts: dict[str, float] = {}
    group_display: dict[str, str] = {}
    group_active: dict[str, bool] = {}
    ref_groups = plan_group_rows(db, reference) if reference is not None else {}
    for name in GROUP_NAMES:
        row = ref_groups.get(name)
        group_amounts[name] = float(row.amount or 0) if row is not None else 0.0
        group_display[name] = (
            row.display_name if row is not None and row.display_name else DISPLAY_NAMES[name]
        )
        group_active[name] = bool(row.is_active) if row is not None else True

    if data.groups is not None:
        for name in GROUP_NAMES:
            if name in data.groups.model_fields_set:
                value = getattr(data.groups, name)
                group_amounts[name] = _validate_group_amount(name, value)

    category_state: dict[int, dict] = {}
    for cat_id, cat in cat_by_id.items():
        row = base_rows.get(cat_id)
        if row is not None:
            category_state[cat_id] = {
                "group_name": map_category_group(row.group_name),
                "amount": float(row.amount) if row.amount is not None else None,
                "alert_threshold": float(row.alert_threshold or 0.80),
                "alert_thresholds": row.alert_thresholds,
                "rollover": bool(row.rollover),
                "is_active": bool(row.is_active),
                "is_new": False,
            }
        else:
            category_state[cat_id] = {
                "group_name": map_category_group(cat.budget_group),
                "amount": None,
                "alert_threshold": 0.80,
                "alert_thresholds": None,
                "rollover": False,
                "is_active": True,
                "is_new": True,
            }

    payload_categories = data.categories or []
    seen_ids: set[int] = set()
    for item in payload_categories:
        cat_id = int(item.category_id)
        if cat_id in seen_ids:
            raise HTTPException(400, f"Categoría duplicada en el plan: {cat_id}")
        seen_ids.add(cat_id)
        if cat_id not in cat_by_id:
            raise HTTPException(400, f"La categoría {cat_id} no pertenece al usuario")
        state = category_state[cat_id]
        if item.group_name is not None:
            if item.group_name not in EXPENSE_GROUPS:
                raise HTTPException(400, "group_name debe ser necesidades o gustos")
            state["group_name"] = item.group_name
        if "amount" in item.model_fields_set:
            previous_amount = state["amount"] if state["is_active"] else None
            new_amount = _validate_category_amount(item.amount)
            state["amount"] = new_amount
            if new_amount is not None:
                state["is_active"] = True
                if previous_amount is None and item.alert_thresholds is None:
                    state["alert_thresholds"] = levels_to_db(list(DEFAULT_ALERT_LEVELS))
                    state["alert_threshold"] = float(DEFAULT_ALERT_LEVELS[0])
        if item.alert_thresholds is not None:
            levels = normalize_levels(item.alert_thresholds)
            if levels is not None:
                state["alert_thresholds"] = levels_to_db(levels)
                state["alert_threshold"] = float(levels[0])

    _validate_envelopes(group_amounts, category_state)

    # Persist only after every validation passed.
    try:
        if plan is None:
            plan_currency = (
                reference.currency
                if reference is not None
                else (legacy_currency_for(db, user_id) or "ARS")
            )
            plan = BudgetPlan(user_id=user_id, month=month, currency=plan_currency)
            db.add(plan)
            db.flush()

        existing_groups = {
            row.name: row
            for row in db.query(BudgetPlanGroup).filter(BudgetPlanGroup.plan_id == plan.id).all()
        }
        for name in GROUP_NAMES:
            row = existing_groups.get(name)
            if row is None:
                db.add(
                    BudgetPlanGroup(
                        plan_id=plan.id,
                        name=name,
                        display_name=group_display[name],
                        amount=group_amounts[name],
                        is_active=group_active[name],
                    )
                )
            else:
                row.amount = group_amounts[name]
                if row.display_name != group_display[name]:
                    row.display_name = group_display[name]
                row.is_active = group_active[name]

        existing_categories = {
            int(row.category_id): row
            for row in db.query(BudgetPlanCategory)
            .filter(BudgetPlanCategory.plan_id == plan.id)
            .all()
        }
        for cat_id, state in category_state.items():
            row = existing_categories.get(cat_id)
            if row is None:
                row = BudgetPlanCategory(
                    plan_id=plan.id,
                    category_id=cat_id,
                    group_name=state["group_name"],
                    amount=state["amount"],
                    alert_threshold=state["alert_threshold"],
                    alert_thresholds=state["alert_thresholds"],
                    rollover=state["rollover"],
                    is_active=state["is_active"],
                )
                db.add(row)
            else:
                row.group_name = state["group_name"]
                row.amount = state["amount"]
                row.alert_threshold = state["alert_threshold"]
                row.alert_thresholds = state["alert_thresholds"]
                row.rollover = state["rollover"]
                row.is_active = state["is_active"]

        for item in payload_categories:
            if item.group_name is None:
                continue
            cat = cat_by_id[int(item.category_id)]
            cat.budget_group = item.group_name

        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except Exception:
        db.rollback()
        raise

    return build_overview(db, user_id, month)


def _validate_assignment_date(db: Session, user_id: int, value: date) -> str:
    cutoff = get_cutoff_month(db, user_id)
    if cutoff is None:
        raise HTTPException(400, "Primero armá el plan del mes para registrar ahorro")
    if value < month_start(cutoff):
        raise HTTPException(400, "La fecha no puede ser anterior al inicio del plan")
    return _fixture_currency_for_month(db, user_id, value)


def _assignment_to_schema(item: BudgetSavingsAssignment) -> BudgetSavingsAssignmentSchema:
    return BudgetSavingsAssignmentSchema(
        id=item.id,
        date=item.date.isoformat(),
        amount=round(float(item.amount), 2),
        currency=item.currency or "ARS",
        label=item.label,
        note=item.note or "",
    )


def create_savings_assignment(
    db: Session, user_id: int, data: BudgetSavingsAssignmentCreate
) -> BudgetSavingsAssignmentSchema:
    amount = _validate_category_amount(data.amount)
    if amount is None:
        raise HTTPException(400, "El monto debe ser mayor a 0")
    currency = _validate_assignment_date(db, user_id, data.date)
    if data.label is not None and data.label not in SAVINGS_LABELS:
        raise HTTPException(400, "label debe ser ahorro, inversion o null")
    item = BudgetSavingsAssignment(
        user_id=user_id,
        date=data.date,
        amount=amount,
        currency=currency,
        label=data.label,
        note=data.note or "",
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return _assignment_to_schema(item)


def update_savings_assignment(
    db: Session, assignment_id: int, user_id: int, data: BudgetSavingsAssignmentUpdate
) -> BudgetSavingsAssignmentSchema:
    item = (
        db.query(BudgetSavingsAssignment)
        .filter(
            BudgetSavingsAssignment.id == assignment_id,
            BudgetSavingsAssignment.user_id == user_id,
        )
        .first()
    )
    if item is None:
        raise HTTPException(404, "Asignación no encontrada")

    new_date = item.date
    if "date" in data.model_fields_set:
        if data.date is None:
            raise HTTPException(400, "La fecha es obligatoria")
        new_date = data.date
    new_amount = float(item.amount)
    if "amount" in data.model_fields_set:
        if data.amount is None:
            raise HTTPException(400, "El monto es obligatorio")
        validated = _validate_category_amount(data.amount)
        if validated is None:
            raise HTTPException(400, "El monto debe ser mayor a 0")
        new_amount = validated

    currency = _validate_assignment_date(db, user_id, new_date)
    if "label" in data.model_fields_set:
        if data.label is not None and data.label not in SAVINGS_LABELS:
            raise HTTPException(400, "label debe ser ahorro, inversion o null")
        item.label = data.label
    if "note" in data.model_fields_set:
        item.note = data.note or ""
    item.date = new_date
    item.amount = new_amount
    item.currency = currency
    db.commit()
    db.refresh(item)
    return _assignment_to_schema(item)


def delete_savings_assignment(db: Session, assignment_id: int, user_id: int) -> dict:
    item = (
        db.query(BudgetSavingsAssignment)
        .filter(
            BudgetSavingsAssignment.id == assignment_id,
            BudgetSavingsAssignment.user_id == user_id,
        )
        .first()
    )
    if item is None:
        raise HTTPException(404, "Asignación no encontrada")
    db.delete(item)
    db.commit()
    return {"ok": True}
