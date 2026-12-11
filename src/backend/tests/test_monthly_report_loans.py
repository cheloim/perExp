"""Monthly report includes the loans snapshot and payments for the month."""

from datetime import date
from decimal import Decimal

from app.models import User, UvaRate
from app.schemas.loans import LoanCreate, LoanPrepaymentCreate
from app.services import loans
from app.services.auth import get_password_hash
from app.services.dashboard_report_html import build_report_html
from app.tasks.monthly_report import _generate_report_data


def _user(db) -> User:
    user = User(
        email="monthly-loans@example.com",
        full_name="Monthly Loans",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _loan(db, user: User, *, entity: str, unit: str, principal: str) -> loans.Loan:
    payload = LoanCreate(
        type="personal",
        entity=entity,
        unit=unit,
        principal=Decimal(principal),
        term_total=12,
        first_due_date=date(2026, 1, 10),
        tna=Decimal("0"),
        tea=Decimal("0"),
    )
    return loans.create_loan(db, user, payload)


def test_monthly_report_includes_active_loans_and_month_payments(db):
    user = _user(db)
    db.query(UvaRate).delete()
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2000.000000"), source="BCRA"))
    db.flush()
    uva_loan = _loan(db, user, entity="Banco UVA", unit="UVA", principal="35000")
    _loan(db, user, entity="Banco ARS", unit="ARS", principal="120000")
    loans.pay_installment(db, user, uva_loan.id, 1, None)

    month = date.today().strftime("%Y-%m")
    report = _generate_report_data(user.id, month, db)

    assert report["loans_has_data"] is True
    assert report["loans_count"] == 2
    assert report["loans_total_debt_raw"] > 0
    assert report["loans_next_payment_raw"] > 0
    assert report["loans_paid_this_month_raw"] > 0

    uva_row = next(row for row in report["loans_summary"] if row["entity"] == "Banco UVA")
    assert uva_row["balance"].endswith("UVA")
    assert uva_row["balance_ars"] is not None
    assert uva_row["payment_ars"] is not None
    assert uva_row["paid_this_month_raw"] > 0

    assert report["version"] == 2
    assert report["credits"]["active_count"] == 2
    assert report["credits"]["pending_installments"] > 0
    assert report["credits"]["prepayments"] == []
    assert report["novelty"]["kind"] == "quiet"
    assert report["next_month"]["month"]
    assert isinstance(report["next_month"]["events"], list)

    html = build_report_html(report, "Monthly Loans")
    assert "Créditos" in html
    assert "Banco UVA" in html
    assert "Banco ARS" in html


def test_monthly_report_includes_the_prepayment_impact(db):
    user = _user(db)
    loan = _loan(db, user, entity="Banco ARS", unit="ARS", principal="1000000")
    loans.create_prepayment(
        db,
        user,
        loan.id,
        LoanPrepaymentCreate(amount=Decimal("500000"), date=date(2026, 1, 5)),
    )

    report = _generate_report_data(user.id, "2026-01", db)

    assert report["version"] == 2
    assert report["credits"]["active_count"] == 1
    assert report["credits"]["pending_installments"] == 6
    assert len(report["credits"]["prepayments"]) == 1
    prepayment = report["credits"]["prepayments"][0]
    assert prepayment["strategy"] == "reduce_term"
    assert prepayment["impact"]["remaining_installments_before"] == 12
    assert prepayment["impact"]["remaining_installments_after"] == 6
    assert report["credits"]["loans"][0]["annulled_installments"] == 6
    assert report["credits"]["loans"][0]["remaining_installments"] == 6
