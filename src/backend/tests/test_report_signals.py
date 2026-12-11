from datetime import date

from app.models import Category, Expense, User
from app.services.auth import get_password_hash
from app.services.encryption import compute_hmac
from app.services.report_signals import build_signals


def _user(db) -> User:
    user = User(
        email="signals@example.com",
        full_name="Signals Tester",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _category(db, user: User, name: str) -> Category:
    category = Category(name=name, color="#6366f1", user_id=user.id)
    db.add(category)
    db.flush()
    return category


def _expense(
    db,
    user: User,
    amount: float,
    description: str,
    day: date,
    category: Category | None = None,
) -> Expense:
    expense = Expense(
        date=day,
        description=description,
        description_hmac=compute_hmac(description),
        amount=amount,
        user_id=user.id,
        category_id=category.id if category else None,
        currency="ARS",
        is_income=False,
    )
    db.add(expense)
    db.flush()
    return expense


def test_budget_cross_sustained_trend_and_new_recurring(db):
    user = _user(db)
    supermarket = _category(db, user, "Supermercado")
    leisure = _category(db, user, "Ocio")

    for month, amount in ((8, 100_000), (9, 110_000), (10, 120_000), (11, 140_000)):
        _expense(db, user, amount, "Coto", date(2026, month, 5), supermarket)
    for month in (8, 9, 10):
        _expense(db, user, 50_000, "Salidas", date(2026, month, 5), leisure)
    _expense(db, user, 130_000, "Salidas", date(2026, 11, 5), leisure)

    _expense(db, user, 9_800, "Max", date(2026, 11, 3))
    _expense(db, user, 9_800, "Max", date(2026, 11, 17))

    result = build_signals(
        "2026-11",
        [user.id],
        db,
        budget_items=[
            {
                "category_name": "Ocio",
                "budget_amount": 120_000,
                "spent": 130_000,
                "percentage": 108.3,
            }
        ],
        recurring_expenses=[{"description": "Max", "total": 19_600, "count": 2}],
    )

    assert result["novelty"]["kind"] == "budget_cross_100"
    assert result["baseline_months"] == ["2026-08", "2026-09", "2026-10"]
    kinds = {(signal["kind"], signal["category"]) for signal in result["signals"]}
    assert ("sustained_up", "Supermercado") in kinds
    assert ("new_recurring", "Max") in kinds
    assert len(result["signals"]) <= 3

    supermarket_compare = next(
        item for item in result["compare_3m"] if item["name"] == "Supermercado"
    )
    assert supermarket_compare["current"] == 140_000
    assert supermarket_compare["average"] == 110_000
    assert supermarket_compare["delta"] == 30_000
    assert supermarket_compare["trend"] == "up"


def test_sustained_down_when_a_category_falls_for_four_months(db):
    user = _user(db)
    transport = _category(db, user, "Transporte")
    for month, amount in ((8, 100_000), (9, 90_000), (10, 80_000), (11, 70_000)):
        _expense(db, user, amount, "YPF", date(2026, month, 5), transport)

    result = build_signals(
        "2026-11",
        [user.id],
        db,
        budget_items=[],
        recurring_expenses=[],
    )

    assert result["novelty"]["kind"] == "sustained_down"
    assert "bajó por 4 meses" in result["novelty"]["message"]


def test_new_recurring_uses_python_aggregation_for_encrypted_descriptions(db):
    user = _user(db)
    _expense(db, user, 9_800, "Max", date(2026, 11, 3))
    _expense(db, user, 9_800, "Max", date(2026, 11, 17))

    result = build_signals(
        "2026-11",
        [user.id],
        db,
        budget_items=[],
        recurring_expenses=None,
    )

    assert result["novelty"]["kind"] == "new_recurring"
    assert "Max" in result["novelty"]["message"]


def test_empty_month_returns_a_quiet_novelty(db):
    user = _user(db)

    result = build_signals(
        "2026-11",
        [user.id],
        db,
        budget_items=[],
        recurring_expenses=[],
    )

    assert result["novelty"]["kind"] == "quiet"
    assert result["signals"] == []
    assert result["compare_3m"] == []
