"""Unit and service tests for loans: French amortization, fees and lifecycle."""

from datetime import date, timedelta
from decimal import Decimal

import pytest
from fastapi import HTTPException

from app.models import (
    Loan,
    LoanInstallment,
    LoanPrepayment,
    LoanScheduleSnapshot,
    User,
    UvaRate,
)
from app.schemas.loans import (
    LoanCancelRequest,
    LoanCreate,
    LoanPayRequest,
    LoanPrepaymentCreate,
    LoanPrepaymentUpdate,
    LoanUpdate,
    expected_tea,
    validate_tna_tea,
)
from app.services import loan_projection, loan_schedules, loans
from app.services.auth import get_password_hash
from app.services.date_utils import add_months


def _user(db, email: str = "loans-service@example.com") -> User:
    user = User(
        email=email,
        full_name="Service Tester",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _create_loan(
    db,
    user: User,
    *,
    tna: str = "0",
    principal: str = "1000000",
    term: int = 12,
    first_due: date = date(2026, 1, 10),
    unit: str = "ARS",
    fee_rate: str = "0.0363",
) -> Loan:
    payload = LoanCreate(
        type="personal",
        entity="Banco Test",
        unit=unit,
        principal=Decimal(principal),
        term_total=term,
        first_due_date=first_due,
        tna=Decimal(tna),
        tea=expected_tea(Decimal(tna)),
        fee_rate=Decimal(fee_rate),
    )
    return loans.create_loan(db, user, payload)


def _seed_uva_rate(db, value: str = "2000.000000") -> UvaRate:
    """Seed a known rate and clear newer committed rows from other test files."""
    db.query(UvaRate).delete()
    rate = UvaRate(date=date(2026, 1, 1), value=Decimal(value), source="BCRA")
    db.add(rate)
    db.flush()
    return rate


def test_french_rows_amortize_the_principal_exactly():
    rows = loans.amortization_rows(Decimal("1000000"), Decimal("36"), 12)

    assert len(rows) == 12
    assert sum(row["capital"] for row in rows) == Decimal("1000000.00")
    assert rows[0]["interest"] == Decimal("30000.00")
    assert rows[-1]["balance"] == Decimal("0.00")
    assert all(row["amount"] > 0 for row in rows)


def test_zero_rate_splits_the_principal_in_equal_installments():
    rows = loans.amortization_rows(Decimal("120000"), Decimal("0"), 12)

    assert rows[0]["amount"] == Decimal("10000.00")
    assert rows[0]["interest"] == Decimal("0.00")
    assert sum(row["capital"] for row in rows) == Decimal("120000.00")


def test_tea_validation_uses_five_hundredths_tolerance():
    tna = Decimal("7.5")
    expected = expected_tea(tna)
    validate_tna_tea(tna, expected)
    validate_tna_tea(tna, expected + Decimal("0.04"))

    with pytest.raises(ValueError):
        validate_tna_tea(tna, expected + Decimal("0.06"))


def test_fee_exemption_uses_the_later_of_quarter_term_and_180_days():
    start = date(2025, 1, 10)

    # 240 installments -> 60 months (2030-01-10), later than 180 days.
    assert loans.fee_exemption_threshold(start, 240) == date(2030, 1, 10)
    # 12 installments -> 3 months, earlier than 180 days.
    assert loans.fee_exemption_threshold(start, 12) == start + timedelta(days=180)


def test_create_new_loan_generates_the_full_schedule(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36")

    assert loan.status == "active"
    assert loan.start_date == date(2025, 12, 10)
    assert loan.next_due_date == date(2026, 1, 10)
    assert loan.paid_installments == 0
    assert loan.current_balance == Decimal("1000000.00")
    assert [item.number for item in loan.installments] == list(range(1, 13))
    assert loan.installments[0].due_date == date(2026, 1, 10)
    assert loan.installments[-1].balance == 0
    assert all(item.status == "pending" for item in loan.installments)


def test_create_started_loan_generates_only_future_installments(db):
    user = _user(db)
    payload = LoanCreate(
        type="hipotecario",
        entity="Banco Nación",
        unit="UVA",
        paid_installments=12,
        current_balance=Decimal("34214.88"),
        remaining_installments=228,
        next_due_date=date(2026, 12, 10),
        tna=Decimal("7.5"),
        tea=Decimal("7.76"),
    )

    loan = loans.create_loan(db, user, payload)

    assert loan.term_total == 240
    assert loan.paid_installments == 12
    assert loan.start_date == add_months(date(2026, 12, 10), -13)
    assert [item.number for item in loan.installments] == list(range(13, 241))
    assert loan.installments[0].due_date == date(2026, 12, 10)
    assert loan.installments[-1].due_date == add_months(date(2026, 12, 10), 227)


def test_small_prepayment_falls_back_to_reduce_installment(db):
    user = _user(db)
    loan = _create_loan(db, user, term=12)
    original_dates = [item.due_date for item in loan.installments]

    loan, prepayment, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("50000"), date=date(2026, 1, 5)),
    )

    assert loan.current_balance == Decimal("950000.00")
    assert loan.status == "active"
    assert prepayment.strategy == "reduce_installment"
    assert prepayment.amount == Decimal("50000.00")
    assert prepayment.fee == Decimal("1815.00")
    assert [item["due_date"] for item in installments] == original_dates
    assert all(item["status"] == "pending" for item in installments)
    assert all(item["amount"] == pytest.approx(79166.67) for item in installments[:-1])
    assert installments[-1]["amount"] == pytest.approx(79166.63)
    assert installments[-1]["balance"] == 0
    assert prepayment.remaining_installments_before == 12
    assert prepayment.remaining_installments_after == 12
    assert prepayment.payment_after == Decimal("79166.67")
    assert prepayment.interest_saved_next_period == Decimal("0")


def test_prepayment_auto_reduces_term_when_it_annuls_a_cuota(db):
    user = _user(db)
    loan = _create_loan(db, user, term=12)
    original_dates = [item.due_date for item in loan.installments]

    loan, prepayment, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("500000"),
            date=date(2026, 1, 5),
        ),
    )

    assert loan.current_balance == Decimal("500000.00")
    assert loan.status == "active"
    assert prepayment.strategy == "reduce_term"
    assert prepayment.amount == Decimal("500000.00")
    assert prepayment.fee == Decimal("18150.00")
    pending = [item for item in installments if item["status"] == "pending"]
    canceled = [item for item in installments if item["status"] == "canceled"]
    assert len(pending) == 6
    assert canceled == []
    assert prepayment.remaining_installments_after == 6
    assert [item["due_date"] for item in pending] == original_dates[:6]
    assert all(item["amount"] == pytest.approx(83333.33) for item in pending[:-1])
    assert pending[-1]["amount"] == pytest.approx(83333.33)
    assert pending[-1]["balance"] == 0
    assert prepayment.remaining_installments_before == 12
    assert prepayment.remaining_installments_after == 6
    assert prepayment.balance_before == Decimal("1000000.00")
    assert prepayment.balance_after == Decimal("500000.00")


def test_prepayment_prorates_the_next_installment_interest(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    original_first = loan.installments[0]
    original_amount = float(original_first.amount)
    original_interest = float(original_first.interest)

    _, _, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("50000"),
            date=date(2025, 12, 31),
        ),
    )

    first = installments[0]
    assert first["interest"] == pytest.approx(49193.55)
    assert first["interest"] < original_interest
    assert first["amount"] < original_amount
    assert first["due_date"] == original_first.due_date


def test_prepayment_on_the_next_due_date_keeps_that_installment(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    original_first = loan.installments[0]
    original_second = loan.installments[1]
    original_balance = float(original_first.balance)
    original_second_interest = float(original_second.interest)

    _, _, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("100000"),
            date=date(2026, 1, 10),
        ),
    )

    first = installments[0]
    assert first["interest"] == pytest.approx(50000.00)
    assert first["amount"] == pytest.approx(float(original_first.amount))
    assert first["capital"] == pytest.approx(float(original_first.capital))
    assert first["balance"] == pytest.approx(original_balance - 100000)
    assert installments[1]["interest"] < original_second_interest


def test_prepayment_before_the_period_uses_the_new_balance_for_the_whole_coupon(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)

    _, _, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("50000"),
            date=date(2025, 12, 1),
        ),
    )

    assert installments[0]["interest"] == pytest.approx(47500.00)
    assert installments[0]["amount"] < 112825.41


def test_preview_prepayment_does_not_persist_and_matches_create(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    initial_balance = loan.current_balance
    initial_rows = [
        (item.number, item.amount, item.capital, item.interest, item.balance)
        for item in loan.installments
    ]
    data = LoanPrepaymentCreate(amount=Decimal("100000"), date=date(2025, 12, 31))

    preview = loans.preview_prepayment(db, user, loan.id, data)

    assert db.query(LoanPrepayment).count() == 0
    db.refresh(loan)
    assert loan.current_balance == initial_balance
    assert [
        (item.number, item.amount, item.capital, item.interest, item.balance)
        for item in loan.installments
    ] == initial_rows
    assert preview["new_balance"] == 900000.0

    _, _, created = loans.create_prepayment(db, user, loan.id, data)
    preview_rows = [
        (item["number"], item["amount"], item["capital"], item["interest"], item["balance"])
        for item in preview["installments"]
    ]
    created_rows = [
        (item["number"], item["amount"], item["capital"], item["interest"], item["balance"])
        for item in created
    ]
    assert preview_rows == created_rows


def test_list_prepayments_orders_newest_first(db):
    user = _user(db)
    loan = _create_loan(db, user, term=12)

    for amount, day in ((Decimal("100000"), 5), (Decimal("200000"), 20)):
        loans.create_prepayment(
            db,
            user,
            loan.id,
            LoanPrepaymentCreate(amount=amount, date=date(2026, 1, day)),
        )

    result = loans.list_prepayments(db, user, loan.id)

    assert [item["amount"] for item in result] == [200000.0, 100000.0]
    assert [item["date"].day for item in result] == [20, 5]


def test_prepayment_after_exemption_has_no_fee(db):
    user = _user(db)
    loan = _create_loan(db, user, term=12)

    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("100000"),
            date=loan.start_date + timedelta(days=180),
        ),
    )

    assert prepayment.fee == Decimal("0.00")


def test_full_prepayment_cancels_pending_installments(db):
    user = _user(db)
    loan = _create_loan(db, user)

    loan, prepayment, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("1000000"), date=date(2026, 1, 5)),
    )

    assert loan.current_balance == 0
    assert loan.status == "paid_off"
    assert prepayment.strategy == "reduce_term"
    assert prepayment.remaining_installments_after == 0
    assert prepayment.balance_after == Decimal("0.00")
    assert all(item["status"] == "canceled" for item in installments)


def test_pay_installment_updates_balance_and_rejects_double_payment(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36")
    first = loan.installments[0]
    expected_balance = first.balance

    loan = loans.pay_installment(db, user, loan.id, 1, LoanPayRequest(paid_at=date(2026, 1, 10)))

    assert loan.paid_installments == 1
    assert loan.current_balance == expected_balance
    assert loan.next_due_date == date(2026, 2, 10)
    assert loan.installments[0].status == "paid"
    assert loan.installments[0].paid_amount == first.amount
    assert loan.installments[0].paid_at is not None

    with pytest.raises(HTTPException) as exc:
        loans.pay_installment(db, user, loan.id, 1, None)
    assert exc.value.status_code == 400


def test_paying_every_installment_closes_the_loan(db):
    user = _user(db)
    loan = _create_loan(db, user)

    for number in range(1, 13):
        loan = loans.pay_installment(db, user, loan.id, number, None)

    assert loan.status == "paid_off"
    assert loan.current_balance == 0
    assert loan.paid_installments == 12


def test_cancel_marks_pending_but_keeps_paid_installments(db):
    user = _user(db)
    loan = _create_loan(db, user)
    loan = loans.pay_installment(db, user, loan.id, 1, None)
    paid_amount = loan.installments[0].paid_amount

    loan = loans.cancel_loan(
        db, user, loan.id, LoanCancelRequest(date=date(2026, 2, 1), notes="Refinanciado")
    )

    assert loan.status == "canceled"
    assert loan.installments[0].status == "paid"
    assert loan.installments[0].paid_amount == paid_amount
    assert all(item.status == "canceled" for item in loan.installments[1:])
    assert "Refinanciado" in loan.notes


def test_update_recalculates_pending_without_touching_paid(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36")
    loan = loans.pay_installment(db, user, loan.id, 1, None)
    paid_row = loan.installments[0]
    paid_amount = paid_row.amount
    paid_balance = paid_row.balance

    loan = loans.update_loan(
        db,
        user,
        loan.id,
        LoanUpdate(tna=Decimal("0"), tea=Decimal("0")),
    )

    assert loan.installments[0].amount == paid_amount
    assert loan.installments[0].balance == paid_balance
    assert loan.installments[1].interest == 0
    assert loan.installments[1].amount == Decimal("84503.45")
    assert sum(item.capital for item in loan.installments[1:]) == loan.current_balance


def test_uva_loan_without_a_cached_rate_keeps_ars_values_empty(db):
    user = _user(db)
    loan = _create_loan(db, user, unit="UVA", principal="35000")
    response = loans.loan_to_response(db, loan, uva=None)
    schedule = loans.schedule_response(loan, None)

    assert response["uva_value"] is None
    assert response["current_balance_ars"] is None
    assert all(item["amount_ars"] is None for item in schedule["installments"])


def test_uva_loan_uses_the_cached_rate_for_ars_estimates(db):
    user = _user(db)
    loan = _create_loan(db, user, unit="UVA", principal="35000")
    rate = _seed_uva_rate(db)

    response = loans.loan_to_response(db, loan, uva=rate)
    schedule = loans.schedule_response(loan, rate)

    assert response["uva_value"] == 2000.0
    assert response["current_balance_ars"] == 70000000.0
    assert response["payment_ars"] == pytest.approx(schedule["installments"][0]["amount_ars"])
    assert schedule["installments"][0]["amount_ars"] == pytest.approx(
        float(loan.installments[0].amount) * 2000
    )


def test_prepayment_over_the_remaining_balance_is_rejected(db):
    user = _user(db)
    loan = _create_loan(db, user, principal="100000")

    with pytest.raises(HTTPException) as exc:
        loans.create_prepayment(
            db,
            user,
            loan.id,
            LoanPrepaymentCreate(amount=Decimal("100001"), date=date(2026, 1, 5)),
        )
    assert exc.value.status_code == 422


def test_ars_loan_rejects_a_uva_prepayment(db):
    user = _user(db)
    loan = _create_loan(db, user)

    with pytest.raises(HTTPException) as exc:
        loans.create_prepayment(
            db,
            user,
            loan.id,
            LoanPrepaymentCreate(amount=Decimal("100"), unit="UVA", date=date(2026, 1, 5)),
        )
    assert exc.value.status_code == 422


def test_uva_prepayment_in_ars_converts_to_uva_and_keeps_dates(db):
    user = _user(db)
    loan = _create_loan(db, user, unit="UVA", principal="35000", term=12)
    _seed_uva_rate(db)

    loan, prepayment, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("7000000"),
            unit="ARS",
            date=date(2026, 1, 5),
        ),
    )

    assert loan.current_balance == Decimal("31500.00")
    assert prepayment.amount == Decimal("3500.00")
    assert prepayment.amount_ars == Decimal("7000000.00")
    assert prepayment.fee == Decimal("254100.00")
    assert prepayment.uva_value == Decimal("2000.000000")
    assert installments[0]["due_date"] == date(2026, 1, 10)


def test_uva_prepayment_in_uva_uses_the_cached_rate_for_the_fee(db):
    user = _user(db)
    loan = _create_loan(db, user, unit="UVA", principal="35000", term=12)
    _seed_uva_rate(db)

    loan, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("3500"),
            unit="UVA",
            date=date(2026, 1, 5),
        ),
    )

    assert loan.current_balance == Decimal("31500.00")
    assert prepayment.amount_ars == Decimal("7000000.00")
    assert prepayment.fee == Decimal("254100.00")
    assert prepayment.uva_value == Decimal("2000.000000")


def test_uva_payment_records_the_ars_equivalent(db):
    user = _user(db)
    loan = _create_loan(db, user, unit="UVA", principal="35000", term=12)
    _seed_uva_rate(db)
    expected_ars = loan.installments[0].amount * Decimal("2000")

    loan = loans.pay_installment(db, user, loan.id, 1, None)

    assert loan.installments[0].paid_amount_ars == expected_ars.quantize(Decimal("0.01"))


def test_update_paid_installments_aligns_the_next_due_date(db):
    user = _user(db)
    loan = _create_loan(db, user)

    loan = loans.update_loan(db, user, loan.id, LoanUpdate(paid_installments=3))

    assert loan.paid_installments == 3
    assert loan.next_due_date == date(2026, 4, 10)


def test_canceled_installments_cannot_be_paid(db):
    user = _user(db)
    loan = _create_loan(db, user)
    loans.cancel_loan(db, user, loan.id, None)

    with pytest.raises(HTTPException) as exc:
        loans.pay_installment(db, user, loan.id, 1, None)
    assert exc.value.status_code == 400


def test_update_cannot_set_term_below_paid_installments(db):
    user = _user(db)
    loan = _create_loan(db, user)
    loans.pay_installment(db, user, loan.id, 1, None)
    loans.pay_installment(db, user, loan.id, 2, None)

    with pytest.raises(HTTPException) as exc:
        loans.update_loan(db, user, loan.id, LoanUpdate(term_total=1))

    assert exc.value.status_code == 422


def test_installments_are_persisted_as_rows(db):
    user = _user(db)
    loan = _create_loan(db, user)

    rows = db.query(LoanInstallment).filter(LoanInstallment.loan_id == loan.id).all()
    assert len(rows) == 12
    assert all(row.status == "pending" for row in rows)


def test_create_loan_stores_an_exact_contractual_snapshot(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36", term=12)

    snapshot = db.query(LoanScheduleSnapshot).filter_by(loan_id=loan.id).one()

    assert snapshot.kind == "contractual"
    assert snapshot.source == "creation"
    assert snapshot.confidence == "exact"
    assert snapshot.as_of == date.today()
    assert snapshot.payload["balance"] == "1000000.00"
    assert snapshot.payload["term_total"] == 12
    assert snapshot.payload["paid_installments"] == 0
    assert len(snapshot.payload["installments"]) == 12
    assert loans.loan_to_response(db, loan)["contract_term_total"] == 12


def test_reduce_term_keeps_the_coupon_and_removes_full_installments(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36)
    original_payment = loan.installments[0].amount
    original_term = loan.term_total

    loan, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("300000"),
            date=add_months(loan.next_due_date, -1) + timedelta(days=5),
        ),
    )

    active = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    assert prepayment.strategy == "reduce_term"
    assert loan.current_balance == Decimal("700000.00")
    assert loan.term_total < original_term
    assert loan.term_total == active[-1].number
    assert len(active) == loan.term_total - loan.paid_installments
    assert sum(item.capital for item in active) == loan.current_balance
    assert active[0].amount == original_payment
    assert active[-1].amount <= original_payment
    assert active[-1].balance == Decimal("0.00")
    assert loan.next_due_date == active[0].due_date


def test_reduce_term_prorates_the_next_interest_and_adjusts_the_final_coupon(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    original_payment = loan.installments[0].amount
    original_term = loan.term_total

    loan, _, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("100000"), date=date(2025, 12, 31)),
    )

    active = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    assert active[0].interest == Decimal("48387.10")
    assert active[0].amount == original_payment
    assert loan.term_total < original_term
    assert active[-1].amount <= original_payment
    assert active[-1].balance == Decimal("0.00")
    assert sum(item.capital for item in active) == loan.current_balance


def test_reduce_term_after_the_due_date_keeps_that_coupon(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    first = loan.installments[0]
    second = loan.installments[1]
    original = (first.amount, first.capital, first.interest, first.balance)
    original_second_interest = second.interest
    original_term = loan.term_total

    loan, _, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("100000"), date=first.due_date),
    )

    active = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    assert (active[0].amount, active[0].capital, active[0].interest) == original[:3]
    assert active[0].balance == original[3] - Decimal("100000.00")
    assert active[1].interest < original_second_interest
    assert loan.term_total < original_term


def test_reduce_installment_remains_available_for_historical_advances(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36", term=12)
    original_term = loan.term_total
    original_dates = [item.due_date for item in loan.installments]

    loan, prepayment, installments = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("50000"),
            date=date(2026, 1, 5),
        ),
    )

    assert prepayment.strategy == "reduce_installment"
    assert loan.term_total == original_term
    assert [item["due_date"] for item in installments] == original_dates


def test_reduce_term_preview_matches_the_created_schedule(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="60", term=12)
    data = LoanPrepaymentCreate(
        amount=Decimal("100000"),
        date=date(2025, 12, 31),
    )

    preview = loans.preview_prepayment(db, user, loan.id, data)
    loan, _, created = loans.create_prepayment(db, user, loan.id, data)

    assert preview["new_term_total"] == loan.term_total
    assert (
        preview["remaining_installments"] == loan.installments[-1].number - loan.paid_installments
    )
    assert preview["end_date"] == loan.installments[-1].due_date
    preview_rows = [
        (item["number"], item["amount"], item["capital"], item["interest"], item["balance"])
        for item in preview["installments"]
    ]
    created_rows = [
        (item["number"], item["amount"], item["capital"], item["interest"], item["balance"])
        for item in created
    ]
    assert preview_rows == created_rows


def test_projection_without_advances_has_identical_lines(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36, first_due=add_months(date.today(), 1))

    projection = loan_projection.get_projection(db, user, loan.id)

    actual_points = projection["actual"]["history"] + projection["actual"]["future"][1:]
    assert [(point["date"], point["balance"]) for point in projection["contractual"]["points"]] == [
        (point["date"], point["balance"]) for point in actual_points
    ]
    assert projection["contractual"]["end_date"] == projection["actual"]["end_date"]
    assert (
        projection["contractual"]["remaining_installments"]
        == projection["actual"]["remaining_installments"]
    )
    assert projection["contractual"]["remaining_interest"] == pytest.approx(
        projection["actual"]["remaining_interest"]
    )
    assert projection["snapshot"]["confidence"] == "exact"


def test_projection_monthly_double_payment_reduces_the_term(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36, first_due=add_months(date.today(), 1))
    monthly_extra = loan.installments[0].amount

    projection = loan_projection.get_projection(db, user, loan.id, monthly_extra)

    assert projection["actual"]["end_date"] == projection["contractual"]["end_date"]
    assert projection["plan"]["end_date"] < projection["contractual"]["end_date"]
    assert (
        projection["plan"]["remaining_installments"]
        < projection["contractual"]["remaining_installments"]
    )
    assert (
        projection["plan"]["remaining_interest"] < projection["contractual"]["remaining_interest"]
    )
    assert projection["plan"]["points"][-1]["balance"] == 0
    assert projection["actual"]["warning"] is None


def test_projection_reduce_term_advance_ends_earlier(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36, first_due=add_months(date.today(), 1))

    loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("300000"), date=date.today()),
    )
    projection = loan_projection.get_projection(db, user, loan.id)

    assert projection["actual"]["end_date"] < projection["contractual"]["end_date"]
    assert (
        projection["actual"]["remaining_installments"]
        < projection["contractual"]["remaining_installments"]
    )


def test_projection_reduce_installment_advance_keeps_the_end_date(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36, first_due=add_months(date.today(), 1))

    loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("10000"),
            date=date.today(),
        ),
    )
    projection = loan_projection.get_projection(db, user, loan.id)

    assert projection["actual"]["end_date"] == projection["contractual"]["end_date"]
    assert (
        projection["actual"]["remaining_installments"]
        == projection["contractual"]["remaining_installments"]
    )
    assert (
        projection["actual"]["remaining_interest"] < projection["contractual"]["remaining_interest"]
    )


def test_projection_reconstructs_the_snapshot_from_the_load_date(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36", term=12, first_due=add_months(date.today(), 1))
    loans.pay_installment(db, user, loan.id, 1, None)
    loans.pay_installment(db, user, loan.id, 2, None)
    loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(
            amount=Decimal("10000"),
            date=date.today(),
        ),
    )
    db.query(LoanScheduleSnapshot).filter_by(loan_id=loan.id).delete()
    db.flush()
    db.expire(loan, ["schedule_snapshots"])

    snapshot = loan_schedules.ensure_snapshot(db, loan)

    assert snapshot.source == "reconstruction"
    assert snapshot.confidence == "reconstructed"
    assert snapshot.as_of == min(loan.created_at.date(), date.today())
    assert snapshot.payload["balance"] == "1000000.00"
    assert snapshot.payload["paid_installments"] == 0
    assert len(snapshot.payload["installments"]) == 12

    projection = loan_projection.get_projection(db, user, loan.id)
    assert projection["actual"]["history"][-1]["balance"] == float(loan.current_balance)
    assert projection["contractual"]["end_date"] == projection["actual"]["end_date"]


def test_inconsistent_existing_loan_falls_back_to_the_migration_date(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=12)
    db.query(LoanScheduleSnapshot).filter_by(loan_id=loan.id).delete()
    loan.current_balance = Decimal("900000")
    db.flush()
    db.expire(loan, ["schedule_snapshots"])

    snapshot = loan_schedules.ensure_snapshot(db, loan)

    assert snapshot.source == "migration"
    assert snapshot.confidence == "fallback"
    assert snapshot.as_of == date.today()
    assert "fecha de migración" in (snapshot.warning or "")
    assert snapshot.payload["balance"] == "900000.00"


def test_projection_keeps_uva_balances_in_uva(db):
    user = _user(db)
    loan = _create_loan(
        db, user, unit="UVA", principal="35000", term=12, first_due=add_months(date.today(), 1)
    )
    _seed_uva_rate(db)

    projection = loan_projection.get_projection(db, user, loan.id)

    assert projection["unit"] == "UVA"
    assert projection["uva_value"] == 2000.0
    assert projection["contractual"]["points"][0]["balance"] == 35000.0
    assert max(point["balance"] for point in projection["actual"]["future"]) <= 35000.0


def test_contract_term_total_survives_a_reduce_term_advance(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="50", term=36)

    loan, _, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("300000"), date=date(2025, 12, 20)),
    )
    response = loans.loan_to_response(db, loan)

    assert response["term_total"] < 36
    assert response["contract_term_total"] == 36


def test_update_next_installment_recalculates_following_coupons(db):
    user = _user(db)
    loan = _create_loan(
        db,
        user,
        tna="36",
        term=12,
        first_due=add_months(date.today(), 1),
    )
    first = loan.installments[0]
    original_balance = loan.current_balance
    original_term = loan.term_total
    new_amount = first.amount + Decimal("50000")

    loan, installments = loans.update_next_installment(db, user, loan.id, new_amount)

    active = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    assert active[0].amount == new_amount
    assert active[0].interest == first.interest
    assert active[0].capital == new_amount - first.interest
    assert active[0].balance == original_balance - active[0].capital
    assert loan.current_balance == original_balance
    assert loan.term_total == original_term
    assert loan.next_due_date == first.due_date
    assert sum(item.capital for item in active) == original_balance
    assert installments[0]["amount"] == float(new_amount)


def test_update_next_installment_rejects_amounts_that_do_not_fit(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36", term=12, first_due=add_months(date.today(), 1))
    first = loan.installments[0]

    with pytest.raises(HTTPException) as below_interest:
        loans.update_next_installment(db, user, loan.id, first.interest)
    assert below_interest.value.status_code == 422

    with pytest.raises(HTTPException) as above_balance:
        loans.update_next_installment(
            db, user, loan.id, loan.current_balance + first.interest + Decimal("1")
        )
    assert above_balance.value.status_code == 422


def test_update_next_installment_can_pay_off_the_loan_when_the_coupon_is_paid(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="36", term=12, first_due=add_months(date.today(), 1))
    first = loan.installments[0]
    payoff = loan.current_balance + first.interest

    loan, _ = loans.update_next_installment(db, user, loan.id, payoff)

    active = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    assert len(active) == 1
    assert active[0].number == first.number
    assert active[0].balance == 0
    assert loan.term_total == first.number
    assert loan.status == "active"

    loan = loans.pay_installment(db, user, loan.id, first.number, None)
    assert loan.status == "paid_off"
    assert loan.current_balance == 0


def test_update_next_installment_last_coupon_must_clear_the_balance(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=1, first_due=add_months(date.today(), 1))
    first = loan.installments[0]

    with pytest.raises(HTTPException) as exc:
        loans.update_next_installment(db, user, loan.id, first.amount - Decimal("1"))
    assert exc.value.status_code == 422

    loan, _ = loans.update_next_installment(db, user, loan.id, loan.current_balance)
    assert loan.installments[0].balance == 0


def test_update_next_installment_requires_an_active_loan(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=1, first_due=add_months(date.today(), 1))
    loans.cancel_loan(db, user, loan.id, None)

    with pytest.raises(HTTPException) as exc:
        loans.update_next_installment(db, user, loan.id, Decimal("1"))
    assert exc.value.status_code == 400


def _loan_state(loan: Loan):
    return (
        loan.current_balance,
        loan.term_total,
        loan.paid_installments,
        loan.next_due_date,
        loan.status,
        [
            (
                item.number,
                item.due_date,
                item.amount,
                item.capital,
                item.interest,
                item.balance,
                item.status,
            )
            for item in sorted(loan.installments, key=lambda row: row.number)
        ],
    )


def test_edit_prepayment_replays_schedule_and_matches_fresh_history(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    edited_loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    _, original, _ = loans.create_prepayment(
        db,
        user,
        edited_loan.id,
        LoanPrepaymentCreate(amount=Decimal("500000"), date=date.today()),
    )
    assert original.strategy == "reduce_term"

    edited_loan, prepayment, installments = loans.update_prepayment(
        db,
        user,
        edited_loan.id,
        original.id,
        LoanPrepaymentUpdate(amount=Decimal("300000")),
    )

    control = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    _, control_prepayment, _ = loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("300000"), date=date.today()),
    )
    assert _loan_state(edited_loan) == _loan_state(control)
    assert prepayment.amount == control_prepayment.amount
    assert prepayment.fee == control_prepayment.fee
    assert prepayment.strategy == control_prepayment.strategy
    assert prepayment.balance_before == control_prepayment.balance_before
    assert prepayment.balance_after == control_prepayment.balance_after
    assert len(installments) == len(control.installments)


def test_delete_prepayment_restores_schedule_and_can_reactivate_paid_off_loan(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    original_state = _loan_state(loan)

    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("1000000"), date=date.today()),
    )
    assert loan.status == "paid_off"
    assert loan.current_balance == Decimal("0.00")

    result = loans.delete_prepayment(db, user, loan.id, prepayment.id)

    assert result == {"ok": True}
    db.refresh(loan)
    assert _loan_state(loan) == original_state
    assert db.query(LoanPrepayment).filter(LoanPrepayment.id == prepayment.id).first() is None


def test_edit_and_delete_middle_prepayment_replays_later_payments_and_advances(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    pay_date = date.today()
    loan = loans.pay_installment(db, user, loan.id, 1, LoanPayRequest(paid_at=pay_date))
    _, first, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("50000"), date=pay_date),
    )
    _, second, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("400000"), date=pay_date + timedelta(days=1)),
    )
    assert first.strategy == "reduce_installment"
    assert second.strategy == "reduce_term"

    edited_loan, edited, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        first.id,
        LoanPrepaymentUpdate(amount=Decimal("20000")),
    )

    control = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    loans.pay_installment(db, user, control.id, 1, LoanPayRequest(paid_at=pay_date))
    _, control_first, _ = loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("20000"), date=pay_date),
    )
    _, control_second, _ = loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("400000"), date=pay_date + timedelta(days=1)),
    )
    db.refresh(edited_loan)
    assert _loan_state(edited_loan) == _loan_state(control)
    edited_impact = loans.prepayment_response(edited)["impact"]
    assert edited_impact is not None
    assert edited.strategy == "reduce_installment"
    assert edited.balance_before == control_first.balance_before
    assert edited.balance_after == control_first.balance_after
    assert edited.fee == control_first.fee
    db.refresh(second)
    assert second.strategy == control_second.strategy
    assert second.balance_before == control_second.balance_before
    assert second.balance_after == control_second.balance_after

    loans.delete_prepayment(db, user, loan.id, edited.id)

    control2 = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    loans.pay_installment(db, user, control2.id, 1, LoanPayRequest(paid_at=pay_date))
    loans.create_prepayment(
        db,
        user,
        control2.id,
        LoanPrepaymentCreate(amount=Decimal("400000"), date=pay_date + timedelta(days=1)),
    )
    db.refresh(edited_loan)
    assert _loan_state(edited_loan) == _loan_state(control2)
    db.refresh(second)
    assert second.balance_before == control2.current_balance + Decimal("400000")
    assert second.balance_after == control2.current_balance


def test_edit_prepayment_rejects_an_amount_above_balance_at_that_time(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=12, first_due=add_months(date.today(), 1))
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("100000"), date=date.today()),
    )

    with pytest.raises(HTTPException) as exc:
        loans.update_prepayment(
            db,
            user,
            loan.id,
            prepayment.id,
            LoanPrepaymentUpdate(amount=Decimal("2000000")),
        )
    assert exc.value.status_code == 422
    db.refresh(loan)
    assert loan.current_balance == Decimal("900000.00")


def test_prepayment_edit_rejects_manual_tna_change_on_paid_off_loan(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("1000000"), date=date.today()),
    )
    assert loan.status == "paid_off"
    new_tna = Decimal("20")
    loan = loans.update_loan(db, user, loan.id, LoanUpdate(tna=new_tna, tea=expected_tea(new_tna)))

    with pytest.raises(HTTPException) as delete_exc:
        loans.delete_prepayment(db, user, loan.id, prepayment.id)
    assert delete_exc.value.status_code == 409

    with pytest.raises(HTTPException) as edit_exc:
        loans.update_prepayment(
            db,
            user,
            loan.id,
            prepayment.id,
            LoanPrepaymentUpdate(amount=Decimal("900000")),
        )
    assert edit_exc.value.status_code == 409


def test_prepayment_edit_returns_422_when_history_becomes_inconsistent(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    pay_date = date.today()
    loans.pay_installment(db, user, loan.id, 1, LoanPayRequest(paid_at=pay_date))
    remaining = loan.current_balance
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=remaining, date=pay_date),
    )
    assert loan.status == "paid_off"

    with pytest.raises(HTTPException) as exc:
        loans.update_prepayment(
            db,
            user,
            loan.id,
            prepayment.id,
            LoanPrepaymentUpdate(
                amount=Decimal("1000000"),
                date=pay_date - timedelta(days=1),
            ),
        )
    assert exc.value.status_code == 422


def test_canceled_loan_stays_canceled_after_prepayment_edit(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=12, first_due=add_months(date.today(), 1))
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("50000"), date=date.today()),
    )
    loans.cancel_loan(db, user, loan.id, None)
    loan, _, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        prepayment.id,
        LoanPrepaymentUpdate(amount=Decimal("20000")),
    )

    assert loan.status == "canceled"
    assert all(item.status == "canceled" for item in loan.installments if item.status != "paid")


def test_same_day_prepayment_before_payment_replays_in_operation_order(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("500000"), date=date.today()),
    )
    loans.pay_installment(db, user, loan.id, 1, LoanPayRequest(paid_at=date.today()))

    loans.delete_prepayment(db, user, loan.id, prepayment.id)

    control = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    loans.pay_installment(db, user, control.id, 1, LoanPayRequest(paid_at=date.today()))
    assert _loan_state(loan) == _loan_state(control)


def test_edit_and_delete_uva_prepayment_replays_schedule(db):
    user = _user(db)
    _seed_uva_rate(db, "2000.000000")
    first_due = add_months(date.today(), 1)
    loan = _create_loan(
        db,
        user,
        tna="7.5",
        principal="35000",
        term=12,
        first_due=first_due,
        unit="UVA",
    )
    original_state = _loan_state(loan)
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("200000"), unit="ARS", date=date.today()),
    )
    assert prepayment.amount == Decimal("100.00")
    assert prepayment.amount_ars == Decimal("200000.00")

    edited_loan, edited, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        prepayment.id,
        LoanPrepaymentUpdate(amount=Decimal("250"), unit="UVA"),
    )
    assert edited.amount == Decimal("250.00")
    assert edited.amount_ars == Decimal("500000.00")
    assert edited_loan.current_balance == Decimal("34750.00")

    loans.delete_prepayment(db, user, loan.id, prepayment.id)
    db.refresh(edited_loan)
    assert _loan_state(edited_loan) == original_state


def _legacy_manual_prepayment(
    db,
    loan: Loan,
    *,
    amount: Decimal,
    strategy: str,
    prepayment_date: date,
) -> LoanPrepayment:
    prepayment = LoanPrepayment(
        loan_id=loan.id,
        date=prepayment_date,
        amount=amount,
        amount_ars=amount,
        fee=loans._money(amount * Decimal("0.0363")),
        strategy=strategy,
        notes="",
    )
    db.add(prepayment)
    before = loans._capture_schedule(loan)
    old_balance = loans._dec(loan.current_balance)
    new_balance = loans._money(old_balance - amount)
    if strategy == "reduce_installment":
        loans._recalculate_after_prepayment(
            loans._pending(loan), loan.tna, old_balance, new_balance, prepayment_date
        )
    else:
        result = loans._reduce_term_rows(
            loans._pending(loan), loan.tna, old_balance, new_balance, prepayment_date
        )
        eliminated = {id(item) for item in result.eliminated}
        loan.installments = [item for item in loan.installments if id(item) not in eliminated]
        if result.active:
            loan.term_total = result.active[-1].number
            loan.next_due_date = result.active[0].due_date
    loan.current_balance = new_balance
    after = loans._capture_schedule(loan)
    loans._store_prepayment_impact(prepayment, before, after, None)
    db.commit()
    return prepayment


def test_legacy_reduce_installment_prepayment_can_be_deleted(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    original_state = _loan_state(loan)
    prepayment = _legacy_manual_prepayment(
        db,
        loan,
        amount=Decimal("500000"),
        strategy="reduce_installment",
        prepayment_date=date.today(),
    )

    loans.delete_prepayment(db, user, loan.id, prepayment.id)
    db.refresh(loan)
    assert _loan_state(loan) == original_state


def test_edit_prepayment_recomputes_strategy_and_later_advances(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    legacy_first = _legacy_manual_prepayment(
        db,
        loan,
        amount=Decimal("400000"),
        strategy="reduce_installment",
        prepayment_date=date.today(),
    )
    _, second, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("60000"), date=date.today()),
    )
    assert second.strategy == "reduce_term"

    edited_loan, edited, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        legacy_first.id,
        LoanPrepaymentUpdate(amount=Decimal("100000")),
    )

    control = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("100000"), date=date.today()),
    )
    _, control_second, _ = loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("60000"), date=date.today()),
    )
    db.refresh(edited_loan)
    db.refresh(second)
    assert edited.strategy == "reduce_term"
    assert second.strategy == "reduce_installment"
    assert control_second.strategy == "reduce_installment"
    assert _loan_state(edited_loan) == _loan_state(control)


def test_prepayment_edit_after_fee_rate_change_works_with_current_rate(db):
    user = _user(db)
    loan = _create_loan(db, user, tna="0", term=12, first_due=add_months(date.today(), 1))
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("100000"), date=date.today()),
    )
    _, historical, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("50000"), date=date.today()),
    )
    historical_fee = historical.fee
    loans.update_loan(db, user, loan.id, LoanUpdate(fee_rate=Decimal("0.02")))

    _, edited, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        prepayment.id,
        LoanPrepaymentUpdate(amount=Decimal("200000")),
    )

    db.refresh(historical)
    assert edited.fee == Decimal("4000.00")
    assert historical.fee == historical_fee


def test_prepayment_after_backdated_payment_replays_with_operation_order(db):
    user = _user(db)
    first_due = add_months(date.today(), 1)
    loan = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    _, prepayment, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("500000"), date=date.today()),
    )
    loans.pay_installment(
        db,
        user,
        loan.id,
        1,
        LoanPayRequest(paid_at=date.today() - timedelta(days=5)),
    )

    loans.delete_prepayment(db, user, loan.id, prepayment.id)

    control = _create_loan(db, user, tna="0", term=12, first_due=first_due)
    loans.pay_installment(
        db,
        user,
        control.id,
        1,
        LoanPayRequest(paid_at=date.today() - timedelta(days=5)),
    )
    assert _loan_state(loan) == _loan_state(control)


def test_out_of_order_prepayment_date_replays_in_creation_order(db):
    user = _user(db)
    first_due = date.today() + timedelta(days=20)
    loan = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    _, later_dated, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("300000"), date=date.today()),
    )
    _, backdated, _ = loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("200000"), date=date.today() - timedelta(days=1)),
    )

    edited_loan, _, _ = loans.update_prepayment(
        db,
        user,
        loan.id,
        backdated.id,
        LoanPrepaymentUpdate(amount=Decimal("150000")),
    )

    control = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("300000"), date=date.today()),
    )
    loans.create_prepayment(
        db,
        user,
        control.id,
        LoanPrepaymentCreate(amount=Decimal("150000"), date=date.today() - timedelta(days=1)),
    )
    assert _loan_state(edited_loan) == _loan_state(control)

    loans.delete_prepayment(db, user, loan.id, later_dated.id)
    control_after_delete = _create_loan(db, user, tna="30", term=12, first_due=first_due)
    loans.create_prepayment(
        db,
        user,
        control_after_delete.id,
        LoanPrepaymentCreate(amount=Decimal("150000"), date=date.today() - timedelta(days=1)),
    )
    db.refresh(edited_loan)
    assert _loan_state(edited_loan) == _loan_state(control_after_delete)
