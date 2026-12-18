"""Monthly budget plan snapshots, compatibility shims and 20% savings."""

import json
from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.database import get_db
from app.models import (
    BudgetPlan,
    BudgetPlanCategory,
    BudgetPlanGroup,
    BudgetSavingsAssignment,
    Category,
    Expense,
    FxRate,
    Group,
    GroupMember,
    Loan,
    LoanPrepayment,
    User,
    UvaRate,
)
from app.schemas import (
    BudgetCreate,
    BudgetGroupUpdate,
    BudgetPlanCategoryUpdate,
    BudgetPlanGroupAmounts,
    BudgetPlanUpdate,
    BudgetSavingsAssignmentCreate,
    BudgetSavingsAssignmentUpdate,
    BudgetUpdate,
)
from app.services import budget_crud, budget_groups, budget_plan, budget_summary
from app.services.auth import get_current_user, get_password_hash
from app.services.budget_assignment import auto_assign_budget_group
from app.services.date_utils import add_months
from app.services.encryption import compute_hmac


def _user(db, email):
    user = User(
        email=email,
        full_name="Budget User",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _category(db, user, name, parent_id=None, budget_group="necesidades"):
    cat = Category(
        name=name,
        user_id=user.id,
        parent_id=parent_id,
        budget_group=budget_group,
    )
    db.add(cat)
    db.flush()
    return cat


def _expense(db, user, amount, category_id, date_=None, currency="ARS", fx_rate=None):
    date_ = date_ or date.today()
    description = f"expense {amount} {date_.isoformat()} {category_id}"
    expense = Expense(
        date=date_,
        description=description,
        description_hmac=compute_hmac(description),
        amount=amount,
        currency=currency,
        fx_rate=fx_rate,
        fx_rate_date=date_ if fx_rate else None,
        fx_rate_source="BNA" if fx_rate else None,
        category_id=category_id,
        user_id=user.id,
        is_income=False,
    )
    db.add(expense)
    db.flush()
    return expense


def _month_shift(months: int) -> str:
    return add_months(date.today().replace(day=1), months).strftime("%Y-%m")


def _create_plan(
    db,
    user,
    month: str | None = None,
    currency: str = "ARS",
    group_amounts: dict[str, float] | None = None,
):
    month = month or date.today().strftime("%Y-%m")
    amounts = {"necesidades": 0.0, "gustos": 0.0, "ahorro": 0.0}
    amounts.update(group_amounts or {})
    plan = BudgetPlan(user_id=user.id, month=month, currency=currency)
    db.add(plan)
    db.flush()
    for name in ("necesidades", "gustos", "ahorro"):
        db.add(
            BudgetPlanGroup(
                plan_id=plan.id,
                name=name,
                display_name=budget_plan.DISPLAY_NAMES[name],
                amount=amounts[name],
                is_active=True,
            )
        )
    db.flush()
    return plan


def _add_plan_row(
    db,
    plan,
    cat,
    *,
    amount=None,
    group_name=None,
    alert_threshold=0.80,
    alert_thresholds=None,
    rollover=False,
):
    row = BudgetPlanCategory(
        plan_id=plan.id,
        category_id=cat.id,
        group_name=group_name or budget_plan.map_category_group(cat.budget_group),
        amount=amount,
        alert_threshold=alert_threshold,
        alert_thresholds=alert_thresholds,
        rollover=rollover,
        is_active=True,
    )
    db.add(row)
    db.flush()
    return row


def _loan(db, user, *, entity="Banco", unit="ARS"):
    loan = Loan(
        user_id=user.id,
        type="personal",
        entity=entity,
        unit=unit,
        principal=Decimal("100000"),
        current_balance=Decimal("100000"),
        tna=Decimal("0"),
        tea=Decimal("0"),
        term_total=12,
        paid_installments=0,
        start_date=date.today(),
        next_due_date=date.today(),
        status="active",
        fee_rate=Decimal("0"),
        notes="",
    )
    db.add(loan)
    db.flush()
    return loan


def _prepayment(
    db,
    loan,
    *,
    date_,
    amount="100",
    amount_ars=None,
    fee="0",
    uva_value=None,
):
    prepayment = LoanPrepayment(
        loan_id=loan.id,
        date=date_,
        amount=Decimal(amount),
        amount_ars=Decimal(amount_ars) if amount_ars is not None else None,
        fee=Decimal(fee),
        strategy="reduce_term",
        uva_value=Decimal(uva_value) if uva_value is not None else None,
        notes="",
    )
    db.add(prepayment)
    db.flush()
    return prepayment


def _group_membership(db, owner, members):
    group = Group(name="Familia", created_by=owner.id)
    db.add(group)
    db.flush()
    for user, status in members:
        db.add(
            GroupMember(
                group_id=group.id,
                user_id=user.id,
                status=status,
                role="owner" if user.id == owner.id else "member",
            )
        )
    db.flush()
    return group


class TestOverviewAndSnapshots:
    def test_overview_without_plan_is_empty_and_does_not_create(self, db):
        user = _user(db, "no-plan@example.com")
        cat = _category(db, user, "Supermercado")
        _expense(db, user, 500, cat.id)

        overview = budget_plan.build_overview(db, user.id, None)

        assert overview.has_plan is False
        assert overview.cutoff_month is None
        assert overview.editable is True
        assert [g.name for g in overview.groups] == ["necesidades", "gustos", "ahorro"]
        assert all(g.amount == 0 for g in overview.groups)
        assert overview.savings.target == 0
        assert overview.savings.manual_assignments == []
        assert overview.savings.prepayments == []
        flat = [item for parent in overview.categories for item in (parent, *parent.children)]
        assert any(
            item.category_name == "Supermercado" and item.spent_amount == 500 for item in flat
        )
        assert db.query(BudgetPlan).count() == 0

    def test_first_plan_must_be_current_month_and_creates_rows(self, db):
        user = _user(db, "first-plan@example.com")
        cat = _category(db, user, "Supermercado")
        future = _month_shift(1)

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db,
                user.id,
                BudgetPlanUpdate(
                    month=future,
                    groups=BudgetPlanGroupAmounts(necesidades=1000, gustos=500, ahorro=200),
                ),
            )
        assert exc.value.status_code == 409
        assert db.query(BudgetPlan).count() == 0

        current = date.today().strftime("%Y-%m")
        overview = budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=current,
                groups=BudgetPlanGroupAmounts(necesidades=1000, gustos=500, ahorro=200),
                categories=[BudgetPlanCategoryUpdate(category_id=cat.id, amount=300)],
            ),
        )

        assert overview.has_plan is True
        assert overview.currency == "ARS"
        assert overview.editable is True
        groups = {g.name: g for g in overview.groups}
        assert groups["necesidades"].amount == 1000
        assert groups["necesidades"].budgeted_categories == 300
        assert groups["necesidades"].unassigned == 700
        assert groups["ahorro"].percentage == 11.76
        assert overview.savings.target == 200
        rows = db.query(BudgetPlanCategory).all()
        assert len(rows) == 1
        assert rows[0].amount == 300
        assert json.loads(rows[0].alert_thresholds) == [0.75, 0.9, 1.0]

    def test_future_snapshot_copies_forward_and_past_months_are_frozen(self, db):
        user = _user(db, "copy@example.com")
        cat = _category(db, user, "Supermercado")
        past = _month_shift(-2)
        current = _month_shift(0)
        future = _month_shift(1)

        past_plan = _create_plan(
            db,
            user,
            past,
            group_amounts={"necesidades": 1000, "gustos": 500, "ahorro": 200},
        )
        _add_plan_row(db, past_plan, cat, amount=100)
        current_plan = _create_plan(
            db,
            user,
            current,
            group_amounts={"necesidades": 1500, "gustos": 500, "ahorro": 200},
        )
        _add_plan_row(db, current_plan, cat, amount=120)

        future_overview = budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=future,
                groups=BudgetPlanGroupAmounts(gustos=600),
                categories=[BudgetPlanCategoryUpdate(category_id=cat.id, amount=130)],
            ),
        )
        future_plan = budget_plan.get_exact_plan(db, user.id, future)
        assert future_plan is not None
        future_groups = {g.name: g.amount for g in future_overview.groups}
        assert future_groups == {"necesidades": 1500, "gustos": 600, "ahorro": 200}
        assert future_plan.currency == current_plan.currency

        past_overview = budget_plan.build_overview(db, user.id, past)
        assert past_overview.has_plan is True
        assert past_overview.editable is False
        assert past_overview.cutoff_month == past
        assert {g.name: g.amount for g in past_overview.groups}["necesidades"] == 1000

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db, user.id, BudgetPlanUpdate(month=past, groups=BudgetPlanGroupAmounts(ahorro=1))
            )
        assert exc.value.status_code == 409

        # Editing the current snapshot never rewrites the past snapshot row.
        budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=current,
                categories=[BudgetPlanCategoryUpdate(category_id=cat.id, amount=250)],
            ),
        )
        past_row = (
            db.query(BudgetPlanCategory)
            .filter(
                BudgetPlanCategory.plan_id == past_plan.id,
                BudgetPlanCategory.category_id == cat.id,
            )
            .one()
        )
        assert past_row.amount == 100

    def test_reads_virtualize_new_categories_and_edits_materialize_them(self, db):
        user = _user(db, "virtual@example.com")
        cat = _category(db, user, "Comida")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(db, user, current, group_amounts={"necesidades": 1000, "gustos": 1000})
        _add_plan_row(db, plan, cat, amount=500)

        later = _category(db, user, "Inversiones", budget_group="ahorro")
        overview = budget_plan.build_overview(db, user.id, current)
        flat = [item for parent in overview.categories for item in (parent, *parent.children)]
        later_item = next(item for item in flat if item.category_name == "Inversiones")
        assert later_item.budget_group == "gustos"
        assert later_item.has_budget is False
        assert (
            db.query(BudgetPlanCategory).filter(BudgetPlanCategory.category_id == later.id).count()
            == 0
        )

        updated = budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=current,
                categories=[
                    BudgetPlanCategoryUpdate(category_id=later.id, group_name="gustos", amount=50),
                    BudgetPlanCategoryUpdate(category_id=cat.id, group_name="gustos"),
                ],
            ),
        )
        assert updated.has_plan is True
        db.refresh(later)
        assert later.budget_group == "gustos"
        db.refresh(cat)
        assert cat.budget_group == "gustos"
        rows = {
            row.category_id: row
            for row in db.query(BudgetPlanCategory)
            .filter(BudgetPlanCategory.plan_id == plan.id)
            .all()
        }
        assert rows[later.id].amount == 50
        assert rows[later.id].group_name == "gustos"
        assert rows[cat.id].group_name == "gustos"

    def test_envelope_validation_is_atomic_and_allows_tolerance(self, db):
        user = _user(db, "envelope@example.com")
        cat1 = _category(db, user, "Alquiler")
        cat2 = _category(db, user, "Servicios")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(
            db,
            user,
            current,
            group_amounts={"necesidades": 100, "gustos": 50, "ahorro": 40},
        )
        _add_plan_row(db, plan, cat1, amount=None)
        _add_plan_row(db, plan, cat2, amount=None)

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db,
                user.id,
                BudgetPlanUpdate(
                    month=current,
                    categories=[
                        BudgetPlanCategoryUpdate(category_id=cat1.id, amount=60),
                        BudgetPlanCategoryUpdate(category_id=cat2.id, amount=50),
                    ],
                ),
            )
        assert exc.value.status_code == 400
        assert "Necesidades" in exc.value.detail
        assert "10.00" in exc.value.detail
        db.expire_all()
        assert {row.amount for row in db.query(BudgetPlanCategory).all()} == {None}

        # Exactly on the envelope (and within the 0.01 tolerance) is accepted.
        budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=current,
                categories=[
                    BudgetPlanCategoryUpdate(category_id=cat1.id, amount=60),
                    BudgetPlanCategoryUpdate(category_id=cat2.id, amount=40.01),
                ],
            ),
        )

        # Raising category budgets above a reduced envelope is also rejected.
        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db,
                user.id,
                BudgetPlanUpdate(month=current, groups=BudgetPlanGroupAmounts(necesidades=50)),
            )
        assert exc.value.status_code == 400
        db.expire_all()
        group = (
            db.query(BudgetPlanGroup)
            .filter(BudgetPlanGroup.plan_id == plan.id, BudgetPlanGroup.name == "necesidades")
            .one()
        )
        assert group.amount == 100

        # amount=null clears the budget but keeps the snapshot row.
        budget_plan.update_plan(
            db,
            user.id,
            BudgetPlanUpdate(
                month=current,
                categories=[BudgetPlanCategoryUpdate(category_id=cat1.id, amount=None)],
            ),
        )
        row = (
            db.query(BudgetPlanCategory)
            .filter(
                BudgetPlanCategory.plan_id == plan.id,
                BudgetPlanCategory.category_id == cat1.id,
            )
            .one()
        )
        assert row.amount is None

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db,
                user.id,
                BudgetPlanUpdate(
                    month=current,
                    categories=[BudgetPlanCategoryUpdate(category_id=cat1.id, amount=0)],
                ),
            )
        assert exc.value.status_code == 400

    def test_envelope_validation_respects_is_active_rows(self, db):
        user = _user(db, "inactive@example.com")
        cat = _category(db, user, "Transporte")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(db, user, current, group_amounts={"necesidades": 100})
        row = _add_plan_row(db, plan, cat, amount=80)
        row.is_active = False
        db.flush()

        overview = budget_plan.build_overview(db, user.id, current)
        needs = next(g for g in overview.groups if g.name == "necesidades")
        assert needs.budgeted_categories == 0
        assert needs.unassigned == 100

    def test_category_belongs_to_user_validation(self, db):
        user = _user(db, "owner-cat@example.com")
        other = _user(db, "other-cat@example.com")
        foreign = _category(db, other, "Ajena")
        current = date.today().strftime("%Y-%m")

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_plan(
                db,
                user.id,
                BudgetPlanUpdate(
                    month=current,
                    groups=BudgetPlanGroupAmounts(necesidades=100),
                    categories=[BudgetPlanCategoryUpdate(category_id=foreign.id, amount=50)],
                ),
            )
        assert exc.value.status_code == 400
        assert db.query(BudgetPlan).count() == 0


class TestLegacyCompatibility:
    def test_init_groups_creates_idempotent_current_plan_and_config(self, db):
        from app.routers.budgets import get_budget_config

        user = _user(db, "init@example.com")
        cat = _category(db, user, "Comida")

        groups = budget_groups.init_default_groups(db, user.id, None)
        assert [g.name for g in groups] == ["necesidades", "gustos", "ahorro"]
        assert all(g.amount == 0 for g in groups)

        groups_again = budget_groups.init_default_groups(db, user.id, 999999)
        assert len(groups_again) == 3
        assert db.query(BudgetPlan).filter(BudgetPlan.user_id == user.id).count() == 1
        assert (
            db.query(BudgetPlanCategory)
            .join(BudgetPlan, BudgetPlan.id == BudgetPlanCategory.plan_id)
            .filter(BudgetPlan.user_id == user.id, BudgetPlanCategory.category_id == cat.id)
            .count()
            == 1
        )
        assert get_budget_config() == {"ahorro_enabled": True}

    def test_budget_crud_shims_enforce_envelope_and_keep_frozen_row(self, db):
        user = _user(db, "legacy-crud@example.com")
        cat1 = _category(db, user, "Supermercado")
        cat2 = _category(db, user, "Farmacia")
        budget_groups.init_default_groups(db, user.id, None)
        groups = {g.name: g for g in budget_groups.list_groups(db, user.id)}
        budget_groups.update_group(
            db,
            groups["necesidades"].id,
            user.id,
            BudgetGroupUpdate(amount=1000),
        )

        created = budget_crud.create_budget(
            db,
            user.id,
            BudgetCreate(category_id=cat1.id, amount=600, alert_thresholds=[0.75, 0.9, 1.0]),
        )
        assert created.amount == 600
        assert created.currency == "ARS"
        assert created.id is not None

        with pytest.raises(HTTPException) as exc:
            budget_crud.create_budget(db, user.id, BudgetCreate(category_id=cat2.id, amount=500))
        assert exc.value.status_code == 400
        assert "Necesidades" in exc.value.detail

        updated = budget_crud.update_budget(
            db, created.id, user.id, BudgetUpdate(amount=700, rollover=True)
        )
        assert updated.amount == 700
        assert updated.rollover is True

        listed = budget_crud.list_budgets(db, user.id)
        assert [item.id for item in listed] == [created.id]

        summary = budget_summary.build_summary(db, user.id, None)
        assert summary.total_budget == 1000
        assert summary.currency == "ARS"

        deleted = budget_crud.delete_budget(db, created.id, user.id)
        assert deleted == {"ok": True}
        assert budget_crud.list_budgets(db, user.id) == []
        row = db.query(BudgetPlanCategory).filter(BudgetPlanCategory.id == created.id).one()
        assert row.amount is None

    def test_legacy_frozen_month_is_rejected(self, db):
        user = _user(db, "legacy-frozen@example.com")
        cat = _category(db, user, "Comida")
        past = _month_shift(-1)
        plan = _create_plan(db, user, past, group_amounts={"necesidades": 1000})
        row = _add_plan_row(db, plan, cat, amount=100)

        with pytest.raises(HTTPException) as exc:
            budget_crud.update_budget(db, row.id, user.id, BudgetUpdate(amount=200))
        assert exc.value.status_code == 409

        with pytest.raises(HTTPException) as exc:
            budget_crud.delete_budget(db, row.id, user.id)
        assert exc.value.status_code == 409

    def test_category_group_auto_assign_and_suggest_use_snapshot(self, db):
        user = _user(db, "assign@example.com")
        cat_ahorro = _category(db, user, "Inversiones", budget_group="ahorro")
        cat_food = _category(db, user, "Supermercado", budget_group="gustos")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(db, user, current, group_amounts={"necesidades": 1000, "gustos": 1000})
        row_inv = _add_plan_row(db, plan, cat_ahorro, amount=100)
        row_food = _add_plan_row(db, plan, cat_food, amount=50)

        from app.services.budget_assignment import (
            assign_category_group,
            auto_assign_all_categories,
        )
        from app.services.budget_suggestions import build_suggestions

        assign_category_group(db, cat_ahorro.id, user.id, "gustos")
        db.refresh(row_inv)
        db.refresh(cat_ahorro)
        assert row_inv.group_name == "gustos"
        assert cat_ahorro.budget_group == "gustos"

        with pytest.raises(HTTPException) as exc:
            assign_category_group(db, cat_ahorro.id, user.id, "ahorro")
        assert exc.value.status_code == 400

        assert auto_assign_budget_group("Ahorro") == "gustos"
        assert auto_assign_budget_group("Café") == "gustos"
        assert auto_assign_budget_group("Supermercado") == "necesidades"

        result = auto_assign_all_categories(db, user.id)
        assert result["ok"] is True
        db.refresh(cat_food)
        assert cat_food.budget_group == "necesidades"
        db.refresh(row_food)
        assert row_food.group_name == "necesidades"
        db.refresh(row_inv)
        assert row_inv.group_name == "gustos"

        _expense(db, user, 1000, cat_food.id, date_=date.today())
        suggestions = build_suggestions(db, user.id, current)
        match = next(s for s in suggestions["suggestions"] if s["category_id"] == cat_food.id)
        assert match["currency"] == "ARS"
        assert match["has_budget"] is True
        assert match["current_budget"] == 50
        assert result["total"] == 2

    def test_groups_endpoint_derives_percentage_and_ahorro_spent(self, db):
        user = _user(db, "groups@example.com")
        cat = _category(db, user, "Comida")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(
            db,
            user,
            current,
            group_amounts={"necesidades": 500, "gustos": 300, "ahorro": 200},
        )
        _add_plan_row(db, plan, cat, amount=250)
        _expense(db, user, 100, cat.id, date_=date.today())
        db.add(
            BudgetSavingsAssignment(
                user_id=user.id,
                date=date.today(),
                amount=75,
                currency="ARS",
                label="ahorro",
                note="",
            )
        )
        db.flush()

        groups = {g.name: g for g in budget_groups.list_groups(db, user.id, current)}
        assert groups["necesidades"].percentage == 50
        assert groups["necesidades"].spent == 100
        assert groups["necesidades"].committed == 250
        assert groups["necesidades"].available == 250
        assert groups["ahorro"].spent == 75
        assert groups["ahorro"].amount == 200


class TestSavingsAndPrepayments:
    def test_monthly_and_accumulated_twenty_percent_with_cutoff(self, db):
        user = _user(db, "savings@example.com")
        cat = _category(db, user, "Comida")
        current = _month_shift(0)
        cutoff = _month_shift(-2)
        before_cutoff = _month_shift(-4)
        plan = _create_plan(
            db,
            user,
            cutoff,
            group_amounts={"necesidades": 1000, "gustos": 500, "ahorro": 1000},
        )
        _add_plan_row(db, plan, cat, amount=500)
        cutoff_day = date(int(cutoff[:4]), int(cutoff[5:7]), 5)
        current_day = date(int(current[:4]), int(current[5:7]), 5)
        current_day_2 = date(int(current[:4]), int(current[5:7]), 6)
        pre_cutoff_day = date(int(before_cutoff[:4]), int(before_cutoff[5:7]), 5)

        db.add_all(
            [
                BudgetSavingsAssignment(
                    user_id=user.id,
                    date=pre_cutoff_day,
                    amount=999,
                    currency="ARS",
                    label=None,
                    note="",
                ),
                BudgetSavingsAssignment(
                    user_id=user.id,
                    date=cutoff_day,
                    amount=200,
                    currency="ARS",
                    label="ahorro",
                    note="",
                ),
                BudgetSavingsAssignment(
                    user_id=user.id,
                    date=current_day,
                    amount=300,
                    currency="ARS",
                    label="ahorro",
                    note="",
                ),
                BudgetSavingsAssignment(
                    user_id=user.id,
                    date=current_day_2,
                    amount=100,
                    currency="ARS",
                    label="inversion",
                    note="",
                ),
            ]
        )
        loan = _loan(db, user, entity="Banco Uno")
        _prepayment(db, loan, date_=cutoff_day, amount="50", amount_ars="50")
        _prepayment(db, loan, date_=current_day, amount="150", amount_ars="150", fee="20")
        db.flush()

        overview = budget_plan.build_overview(db, user.id, current)
        savings = overview.savings
        assert savings.target == 1000
        assert savings.ahorro_inversion.assigned == 400
        assert savings.adelantos.assigned == 150
        assert savings.assigned == 550
        assert savings.ahorro_inversion.accumulated == 600
        assert savings.adelantos.accumulated == 200
        assert savings.accumulated == 800
        assert savings.percentage == pytest.approx(0.55)
        assert savings.remaining == 450
        assert savings.met is False
        assert savings.cutoff_month == cutoff
        assert len(savings.manual_assignments) == 2
        assert len(savings.prepayments) == 1
        assert savings.prepayments[0].amount == 150
        assert savings.prepayments[0].loan_label == "Banco Uno"

        cutoff_overview = budget_plan.build_overview(db, user.id, cutoff)
        assert cutoff_overview.savings.assigned == 250
        assert cutoff_overview.savings.accumulated == 250
        assert len(cutoff_overview.savings.manual_assignments) == 1
        assert len(cutoff_overview.savings.prepayments) == 1

        early_overview = budget_plan.build_overview(db, user.id, _month_shift(-4))
        assert early_overview.savings.assigned == 0
        assert early_overview.savings.accumulated == 0
        assert early_overview.savings.manual_assignments == []
        assert early_overview.savings.prepayments == []

        db.add(
            BudgetSavingsAssignment(
                user_id=user.id,
                date=current_day,
                amount=500,
                currency="ARS",
                label="ahorro",
                note="",
            )
        )
        db.flush()
        met = budget_plan.build_overview(db, user.id, current).savings
        assert met.met is True
        assert met.remaining == -50

    def test_savings_assignment_crud_validates_plan_cutoff_and_scope(self, db):
        user = _user(db, "assign-crud@example.com")
        other = _user(db, "assign-other@example.com")
        current = date.today().strftime("%Y-%m")
        with pytest.raises(HTTPException) as exc:
            budget_plan.create_savings_assignment(
                db,
                user.id,
                BudgetSavingsAssignmentCreate(date=date.today(), amount=100),
            )
        assert exc.value.status_code == 400

        _create_plan(db, user, current, group_amounts={"ahorro": 500})
        before = date.today() - timedelta(days=40)
        if before.strftime("%Y-%m") == current:
            before = date(int(current[:4]), int(current[5:7]), 1) - timedelta(days=1)
        with pytest.raises(HTTPException) as exc:
            budget_plan.create_savings_assignment(
                db,
                user.id,
                BudgetSavingsAssignmentCreate(date=before, amount=100),
            )
        assert exc.value.status_code == 400

        created = budget_plan.create_savings_assignment(
            db,
            user.id,
            BudgetSavingsAssignmentCreate(
                date=date.today(), amount=120, label="inversion", note="Nota privada"
            ),
        )
        assert created.amount == 120
        assert created.label == "inversion"
        assert created.note == "Nota privada"
        raw = db.execute(
            __import__("sqlalchemy").text(
                "SELECT note FROM budget_savings_assignments WHERE id = :id"
            ),
            {"id": created.id},
        ).scalar_one()
        assert raw != "Nota privada"

        updated = budget_plan.update_savings_assignment(
            db,
            created.id,
            user.id,
            BudgetSavingsAssignmentUpdate(amount=150, label=None, note="Otra"),
        )
        assert updated.amount == 150
        assert updated.label is None
        assert updated.note == "Otra"

        with pytest.raises(HTTPException) as exc:
            budget_plan.update_savings_assignment(
                db, created.id, other.id, BudgetSavingsAssignmentUpdate(amount=10)
            )
        assert exc.value.status_code == 404
        with pytest.raises(HTTPException) as exc:
            budget_plan.delete_savings_assignment(db, created.id, other.id)
        assert exc.value.status_code == 404

        assert budget_plan.delete_savings_assignment(db, created.id, user.id) == {"ok": True}
        assert (
            db.query(BudgetSavingsAssignment)
            .filter(BudgetSavingsAssignment.id == created.id)
            .first()
            is None
        )

    def test_prepayments_respect_family_scope_uva_and_missing_conversion(self, db):
        owner = _user(db, "prepay-owner@example.com")
        accepted = _user(db, "prepay-accepted@example.com")
        pending = _user(db, "prepay-pending@example.com")
        outsider = _user(db, "prepay-outsider@example.com")
        _group_membership(
            db,
            owner,
            [
                (owner, "accepted"),
                (accepted, "accepted"),
                (pending, "pending"),
            ],
        )
        current = date.today().strftime("%Y-%m")
        _create_plan(db, owner, current, group_amounts={"ahorro": 1000})
        day = date(int(current[:4]), int(current[5:7]), 10)

        _prepayment(db, _loan(db, owner, entity="Propio"), date_=day, amount_ars="100")
        _prepayment(db, _loan(db, accepted, entity="Familiar"), date_=day, amount_ars="200")
        _prepayment(db, _loan(db, pending, entity="Pendiente"), date_=day, amount_ars="300")
        _prepayment(db, _loan(db, outsider, entity="Ajeno"), date_=day, amount_ars="400")

        uva_loan = _loan(db, accepted, entity="UVA Banco", unit="UVA")
        _prepayment(
            db,
            uva_loan,
            date_=day,
            amount="2",
            amount_ars=None,
            uva_value="500",
        )
        db.add(UvaRate(date=day - timedelta(days=2), value=Decimal("300"), source="BCRA"))
        db.flush()
        _prepayment(db, uva_loan, date_=day, amount="2", amount_ars=None, uva_value=None)

        ars_loan = _loan(db, owner, entity="ARS Fallback")
        _prepayment(db, ars_loan, date_=day, amount="50", amount_ars=None)

        overview = budget_plan.build_overview(db, owner.id, current)
        savings = overview.savings
        # 100 + 200 + 1000 (uva_value) + 600 (UvaRate fallback) + 50 (ARS) = 1950
        assert savings.adelantos.assigned == 1950
        labels = {item.loan_label for item in savings.prepayments}
        assert "Familiar" in labels
        assert "Pendiente" not in labels
        assert "Ajeno" not in labels

        # UVA without any recorded/available conversion is omitted explicitly.
        missing_owner = _user(db, "prepay-missing-uva@example.com")
        _create_plan(db, missing_owner, current, group_amounts={"ahorro": 1000})
        db.query(UvaRate).delete()
        db.flush()
        another_uva = _loan(db, missing_owner, entity="UVA Sin Tasa", unit="UVA")
        _prepayment(db, another_uva, date_=day, amount="3", amount_ars=None, uva_value=None)
        missing_overview = budget_plan.build_overview(db, missing_owner.id, current)
        assert missing_overview.savings.adelantos.assigned == 0
        assert "UVA Sin Tasa" not in {
            item.loan_label for item in missing_overview.savings.prepayments
        }

    def test_savings_currency_conversion_uses_fallback_rate(self, db):
        user = _user(db, "usd-savings@example.com")
        current = date.today().strftime("%Y-%m")
        _create_plan(db, user, current, currency="USD", group_amounts={"ahorro": 1000})
        db.add(
            FxRate(
                date=date.today(),
                source="BNA",
                base="USD",
                quote="ARS",
                rate=1000.0,
            )
        )
        day = date(int(current[:4]), int(current[5:7]), 5)
        db.add(
            BudgetSavingsAssignment(
                user_id=user.id,
                date=day,
                amount=5000,
                currency="ARS",
                label="ahorro",
                note="",
            )
        )
        loan = _loan(db, user, entity="Banco")
        _prepayment(db, loan, date_=day, amount="20", amount_ars="20000")
        db.flush()

        overview = budget_plan.build_overview(db, user.id, current)
        assert overview.currency == "USD"
        assert overview.fx_rate == 1000.0
        assert overview.fx_rate_source == "BNA"
        assert overview.savings.ahorro_inversion.assigned == 5.0
        assert overview.savings.adelantos.assigned == 20.0
        assert overview.savings.manual_assignments[0].amount == 5.0
        assert overview.savings.manual_assignments[0].currency == "USD"
        assert overview.savings.prepayments[0].amount == 20.0


class TestSnapshotAlertsAndReports:
    def test_daily_task_alerts_only_categories_from_snapshot(self, db, monkeypatch):
        from app.models import Notification
        from app.tasks import budgets as budget_tasks

        user = _user(db, "task-alert@example.com")
        cat = _category(db, user, "Supermercado")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(
            db,
            user,
            current,
            group_amounts={"necesidades": 100, "gustos": 0, "ahorro": 0},
        )
        _add_plan_row(
            db,
            plan,
            cat,
            amount=1000,
            alert_thresholds="[0.75, 0.9, 1.0]",
        )
        _expense(db, user, 800, cat.id, date_=date.today())

        class _SessionProxy:
            def __init__(self, session):
                self._session = session

            def __getattr__(self, name):
                return getattr(self._session, name)

            def close(self):
                pass

        monkeypatch.setattr(budget_tasks, "SessionLocal", lambda: _SessionProxy(db))
        monkeypatch.setattr("app.services.task_tracker.record_task_run", lambda *a, **k: None)
        budget_tasks.check_budget_alerts()
        db.commit()

        notifications = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .all()
        )
        assert len(notifications) == 1
        payload = json.loads(notifications[0].data)
        assert payload["category_id"] == cat.id
        assert payload["level"] == 0.75

    def test_monthly_report_groups_show_ahorro_assigned_as_spent(self, db, monkeypatch):
        from app.tasks.monthly_report import _generate_report_data

        monkeypatch.delenv("LLM_API_KEY", raising=False)
        user = _user(db, "monthly-plan@example.com")
        current = date.today().strftime("%Y-%m")
        plan = _create_plan(
            db,
            user,
            current,
            group_amounts={"necesidades": 1000, "gustos": 500, "ahorro": 200},
        )
        cat = _category(db, user, "Comida")
        _add_plan_row(db, plan, cat, amount=400)
        _expense(db, user, 100, cat.id, date_=date.today())
        db.add(
            BudgetSavingsAssignment(
                user_id=user.id,
                date=date.today(),
                amount=75,
                currency="ARS",
                label="ahorro",
                note="",
            )
        )
        db.flush()

        report = _generate_report_data(user.id, current, db)
        groups = {group["name"]: group for group in report["budget_groups"]}
        assert groups["Ahorro"]["amount"] == 200
        assert groups["Ahorro"]["spent"] == 75
        assert any(item["category_name"] == "Comida" for item in report["budgets"])


class TestBudgetHttpEndpoints:
    @pytest.fixture
    def http_client(self, db):
        def _make(user):
            from main import app

            app.dependency_overrides[get_db] = lambda: db
            app.dependency_overrides[get_current_user] = lambda: user
            return TestClient(app)

        yield _make

        from main import app

        app.dependency_overrides.clear()

    def test_new_endpoints_require_authentication(self, db):
        from main import app

        app.dependency_overrides[get_db] = lambda: db
        client = TestClient(app)
        current = date.today().strftime("%Y-%m")
        try:
            assert client.get("/budgets/overview").status_code == 401
            assert client.put("/budgets/plan", json={"month": current}).status_code == 401
            assert (
                client.post(
                    "/budgets/savings/assignments",
                    json={"date": date.today().isoformat(), "amount": 10},
                ).status_code
                == 401
            )
        finally:
            app.dependency_overrides.clear()

    def test_overview_plan_and_savings_flow(self, db, http_client):
        user = _user(db, "http-owner@example.com")
        cat = _category(db, user, "Supermercado")
        client = http_client(user)
        current = date.today().strftime("%Y-%m")
        today_iso = date.today().isoformat()

        initial = client.get("/budgets/overview")
        assert initial.status_code == 200, initial.text
        assert initial.json()["has_plan"] is False

        saved = client.put(
            "/budgets/plan",
            json={
                "month": current,
                "groups": {"necesidades": 1000, "gustos": 500, "ahorro": 200},
                "categories": [{"category_id": cat.id, "amount": 300}],
            },
        )
        assert saved.status_code == 200, saved.text
        body = saved.json()
        assert body["has_plan"] is True
        category_item = body["categories"][0]
        assert category_item["category_id"] == cat.id
        assert category_item["budget_amount"] == 300
        assert category_item["alert_thresholds"] == [0.75, 0.9, 1.0]

        created = client.post(
            "/budgets/savings/assignments",
            json={
                "date": today_iso,
                "amount": 50,
                "label": "inversion",
                "note": "FCI",
            },
        )
        assert created.status_code == 201, created.text
        assignment_id = created.json()["id"]
        assert created.json()["label"] == "inversion"

        updated = client.put(f"/budgets/savings/assignments/{assignment_id}", json={"amount": 75})
        assert updated.status_code == 200, updated.text
        assert updated.json()["amount"] == 75

        overview = client.get(f"/budgets/overview?month={current}")
        assert overview.status_code == 200
        savings = overview.json()["savings"]
        assert savings["assigned"] == 75
        assert savings["accumulated"] == 75
        assert [item["amount"] for item in savings["manual_assignments"]] == [75]

        overflow = client.put(
            "/budgets/plan",
            json={"month": current, "categories": [{"category_id": cat.id, "amount": 1200}]},
        )
        assert overflow.status_code == 400

        frozen = client.put(
            "/budgets/plan",
            json={"month": _month_shift(-1), "groups": {"necesidades": 10}},
        )
        assert frozen.status_code == 409

        assert client.get("/budgets/overview?month=2026-13").status_code == 400

        deleted = client.delete(f"/budgets/savings/assignments/{assignment_id}")
        assert deleted.status_code == 200, deleted.text
        after_delete = client.get(f"/budgets/overview?month={current}").json()
        assert after_delete["savings"]["manual_assignments"] == []
        assert after_delete["savings"]["assigned"] == 0

        # Re-create an assignment to verify another user cannot mutate it.
        second = client.post(
            "/budgets/savings/assignments",
            json={"date": today_iso, "amount": 20},
        )
        assert second.status_code == 201
        second_id = second.json()["id"]

        other_user = _user(db, "http-other@example.com")
        other_client = http_client(other_user)
        assert (
            other_client.put(
                f"/budgets/savings/assignments/{second_id}", json={"amount": 30}
            ).status_code
            == 404
        )
        assert other_client.delete(f"/budgets/savings/assignments/{second_id}").status_code == 404
