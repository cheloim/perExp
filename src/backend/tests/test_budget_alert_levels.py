"""Tests for multi-level budget alerts (issue #171).

Levels default to [0.75, 0.90, 1.0]. A run sends one alert, at the highest
newly crossed level; lower levels are covered by the higher one.
"""

from datetime import date


def _make_user(db, email):
    from app.models import User
    from app.services.auth import get_password_hash

    user = User(
        email=email,
        full_name="Alert User",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _make_category(db, user, name):
    from app.models import Category

    cat = Category(name=name, user_id=user.id, budget_group="necesidades")
    db.add(cat)
    db.flush()
    return cat


def _make_expense(db, user, amount, category_id, date_):
    from app.models import Expense
    from app.services.encryption import compute_hmac

    desc = f"alert {amount} {date_.isoformat()} {category_id}"
    expense = Expense(
        date=date_,
        description=desc,
        description_hmac=compute_hmac(desc),
        amount=amount,
        category_id=category_id,
        user_id=user.id,
        is_income=False,
    )
    db.add(expense)
    db.flush()
    return expense


def _make_snapshot_budget(db, user, cat, amount, thresholds="[0.75, 0.9, 1.0]"):
    from app.models import BudgetPlan, BudgetPlanCategory, BudgetPlanGroup

    month = date.today().strftime("%Y-%m")
    plan = BudgetPlan(user_id=user.id, month=month, currency="ARS")
    db.add(plan)
    db.flush()
    for name, display, group_amount in (
        ("necesidades", "Necesidades", max(amount, 1_000.0)),
        ("gustos", "Gustos", 0),
        ("ahorro", "Ahorro", 0),
    ):
        db.add(
            BudgetPlanGroup(
                plan_id=plan.id,
                name=name,
                display_name=display,
                amount=group_amount,
                is_active=True,
            )
        )
    row = BudgetPlanCategory(
        plan_id=plan.id,
        category_id=cat.id,
        group_name="necesidades",
        amount=amount,
        alert_threshold=0.75,
        alert_thresholds=thresholds,
        rollover=False,
        is_active=True,
    )
    db.add(row)
    db.flush()
    return row


class TestAlertLevelsHelper:
    def test_default_levels(self):
        from app.services.budget_helpers import DEFAULT_ALERT_LEVELS

        assert DEFAULT_ALERT_LEVELS == [0.75, 0.90, 1.0]

    def test_get_levels_from_budget_json(self, db):
        from app.models import Budget
        from app.services.budget_helpers import get_alert_levels

        user = _make_user(db, "levels1@test.com")
        cat = _make_category(db, user, "Supermercado")
        budget = Budget(
            user_id=user.id,
            category_id=cat.id,
            amount=100000,
            alert_thresholds="[0.75, 0.9, 1.0]",
        )
        assert get_alert_levels(budget) == [0.75, 0.9, 1.0]

    def test_get_levels_fallback_to_legacy_threshold(self, db):
        from app.models import Budget
        from app.services.budget_helpers import get_alert_levels

        user = _make_user(db, "levels2@test.com")
        cat = _make_category(db, user, "Taxi")
        budget = Budget(user_id=user.id, category_id=cat.id, amount=50000, alert_threshold=0.8)
        assert get_alert_levels(budget) == [0.8]

    def test_levels_crossed(self):
        from app.services.budget_helpers import levels_crossed

        assert levels_crossed(0.5, [0.75, 0.9, 1.0]) == []
        assert levels_crossed(0.8, [0.75, 0.9, 1.0]) == [0.75]
        assert levels_crossed(0.95, [0.75, 0.9, 1.0]) == [0.75, 0.9]
        assert levels_crossed(1.2, [0.75, 0.9, 1.0]) == [0.75, 0.9, 1.0]

    def test_highest_new_alert_level_collapses_a_jump_into_one_alert(self):
        from app.services.budget_helpers import highest_new_alert_level

        levels = [0.75, 0.9, 1.0]
        assert highest_new_alert_level(1.46, levels, set()) == 1.0
        assert highest_new_alert_level(1.46, levels, {0.75}) == 1.0
        assert highest_new_alert_level(1.46, levels, {0.75, 0.9}) == 1.0
        assert highest_new_alert_level(1.46, levels, {0.75, 1.0}) is None
        assert highest_new_alert_level(0.8, levels, set()) == 0.75
        assert highest_new_alert_level(0.95, levels, {0.75}) == 0.9
        assert highest_new_alert_level(0.8, levels, {0.75}) is None


class TestEscalatedNotifications:
    def test_first_cross_creates_one_notification_per_level(self, db):
        from app.models import Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc1@test.com")
        cat = _make_category(db, user, "Delivery")
        _make_snapshot_budget(db, user, cat, 10000)

        today = date.today()
        _make_expense(db, user, 8000, cat.id, today)  # 80% -> crosses 0.75 only
        check_budget_threshold_on_expense(db, user.id, cat.id, 8000)
        db.commit()

        notifs = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .all()
        )
        assert len(notifs) == 1
        assert '"level": 0.75' in notifs[0].data

    def test_jump_crossing_several_levels_sends_only_the_highest(self, db):
        from app.models import Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc2@test.com")
        cat = _make_category(db, user, "Restaurantes")
        _make_snapshot_budget(db, user, cat, 10000)

        today = date.today()
        _make_expense(db, user, 8000, cat.id, today)
        check_budget_threshold_on_expense(db, user.id, cat.id, 8000)
        db.commit()
        _make_expense(db, user, 2000, cat.id, today)  # total 100% -> crosses 0.9 + 1.0
        check_budget_threshold_on_expense(db, user.id, cat.id, 2000)
        db.commit()

        notifs = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .all()
        )
        levels = sorted(
            __import__("json").loads(n.data)["level"] for n in notifs if "level" in n.data
        )
        assert levels == [0.75, 1.0]

    def test_one_run_at_146_percent_sends_one_alert(self, db):
        from app.models import Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc4@test.com")
        cat = _make_category(db, user, "Necesidades")
        _make_snapshot_budget(db, user, cat, 1_500_000)

        today = date.today()
        _make_expense(db, user, 2_191_776, cat.id, today)
        check_budget_threshold_on_expense(db, user.id, cat.id, 2_191_776)
        db.commit()

        notifs = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .all()
        )
        assert len(notifs) == 1
        assert '"level": 1.0' in notifs[0].data

    def test_macro_group_does_not_emit_alerts(self, db):
        from app.models import BudgetPlan, BudgetPlanCategory, BudgetPlanGroup, Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc6@test.com")
        cat = _make_category(db, user, "Necesidades")
        month = date.today().strftime("%Y-%m")
        plan = BudgetPlan(user_id=user.id, month=month, currency="ARS")
        db.add(plan)
        db.flush()
        db.add(
            BudgetPlanGroup(
                plan_id=plan.id,
                name="necesidades",
                display_name="Necesidades",
                amount=1_500_000,
                is_active=True,
            )
        )
        db.add(
            BudgetPlanCategory(
                plan_id=plan.id,
                category_id=cat.id,
                group_name="necesidades",
                amount=None,
                alert_threshold=0.80,
                is_active=True,
            )
        )
        db.flush()

        today = date.today()
        _make_expense(db, user, 2_191_776, cat.id, today)
        check_budget_threshold_on_expense(db, user.id, cat.id, 2_191_776)
        db.commit()

        assert (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .count()
            == 0
        )

    def test_a_read_alert_does_not_rearm_the_same_level(self, db):
        from app.models import Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc5@test.com")
        cat = _make_category(db, user, "Combustible")
        _make_snapshot_budget(db, user, cat, 10000)

        today = date.today()
        _make_expense(db, user, 8000, cat.id, today)
        check_budget_threshold_on_expense(db, user.id, cat.id, 8000)
        db.commit()
        notification = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .one()
        )
        notification.read = True
        db.commit()

        _make_expense(db, user, 100, cat.id, today)  # still 81%
        check_budget_threshold_on_expense(db, user.id, cat.id, 100)
        db.commit()

        assert (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .count()
            == 1
        )

    def test_no_duplicate_for_same_level(self, db):
        from app.models import Notification
        from app.services.budget_helpers import check_budget_threshold_on_expense

        user = _make_user(db, "esc3@test.com")
        cat = _make_category(db, user, "Combustible")
        _make_snapshot_budget(db, user, cat, 10000)

        today = date.today()
        _make_expense(db, user, 8000, cat.id, today)
        check_budget_threshold_on_expense(db, user.id, cat.id, 8000)
        db.commit()
        _make_expense(db, user, 100, cat.id, today)  # still 81%, same level
        check_budget_threshold_on_expense(db, user.id, cat.id, 100)
        db.commit()

        notifs = (
            db.query(Notification)
            .filter(
                Notification.user_id == user.id,
                Notification.type == "budget_warning",
            )
            .all()
        )
        assert len(notifs) == 1
