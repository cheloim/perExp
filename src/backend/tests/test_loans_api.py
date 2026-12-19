"""Integration tests for the loans HTTP API and its access rules."""

import os
from datetime import date
from decimal import Decimal

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-ci-that-is-at-least-32-chars")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Group, GroupMember, Loan, User, UvaRate
from app.schemas.loans import expected_tea
from app.services.auth import get_current_user, get_password_hash
from app.services.date_utils import add_months
from main import app


def _user(db: Session, email: str, name: str = "Loan Tester") -> User:
    user = User(
        email=email,
        full_name=name,
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _client(db: Session, user: User) -> TestClient:
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def _payload(**overrides) -> dict:
    payload = {
        "type": "personal",
        "entity": "Banco Test",
        "unit": "ARS",
        "principal": "1000000",
        "term_total": 12,
        "first_due_date": "2026-01-10",
        "tna": "0",
        "tea": "0",
    }
    payload.update(overrides)
    return payload


def _loan_id(response) -> int:
    assert response.status_code == 201, response.text
    return response.json()["id"]


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


def test_endpoints_require_authentication(db):
    app.dependency_overrides[get_db] = lambda: db
    client = TestClient(app)

    assert client.get("/loans").status_code == 401
    assert client.get("/loans/1/projection").status_code == 401
    assert client.patch("/loans/1/installments/next", json={"amount": "1000"}).status_code == 401
    assert client.put("/loans/1/prepayments/1", json={"amount": "1000"}).status_code == 401
    assert client.delete("/loans/1/prepayments/1").status_code == 401
    assert client.get("/uva/rate").status_code == 401


def test_create_read_list_and_schedule(db, test_user):
    client = _client(db, test_user)
    created = client.post("/loans", json=_payload())
    loan_id = _loan_id(created)
    body = created.json()

    assert body["user_name"] == "Test, User"
    assert body["entity"] == "Banco Test"
    assert body["status"] == "active"
    assert body["current_balance"] == 1000000.0
    assert body["payment"] == pytest.approx(83333.33)
    assert body["remaining_installments"] == 12

    listed = client.get("/loans")
    assert listed.status_code == 200
    assert [row["id"] for row in listed.json()] == [loan_id]

    detail = client.get(f"/loans/{loan_id}")
    assert detail.status_code == 200
    assert detail.json()["id"] == loan_id

    schedule = client.get(f"/loans/{loan_id}/schedule")
    assert schedule.status_code == 200
    rows = schedule.json()["installments"]
    assert [row["number"] for row in rows] == list(range(1, 13))
    assert rows[0]["amount_ars"] == pytest.approx(rows[0]["amount"])


def test_started_loan_maps_paid_and_remaining_installments(db, test_user):
    client = _client(db, test_user)
    response = client.post(
        "/loans",
        json={
            "type": "hipotecario",
            "entity": "Banco Nación",
            "unit": "UVA",
            "paid_installments": 12,
            "current_balance": "34214.88",
            "remaining_installments": 228,
            "next_due_date": "2026-12-10",
            "tna": "7.5",
            "tea": str(expected_tea(Decimal("7.5"))),
        },
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["term_total"] == 240
    assert body["paid_installments"] == 12
    assert body["remaining_installments"] == 228
    assert body["start_date"] == "2025-11-10"

    db.query(UvaRate).delete()
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2229.300000"), source="BCRA"))
    db.flush()
    schedule = client.get(f"/loans/{body['id']}/schedule").json()
    numbers = [row["number"] for row in schedule["installments"]]
    assert numbers[0] == 13
    assert numbers[-1] == 240
    assert schedule["uva_value"] == 2229.3
    assert schedule["installments"][0]["amount_ars"] == pytest.approx(
        schedule["installments"][0]["amount"] * 2229.3
    )


def test_inconsistent_tna_tea_is_rejected(db, test_user):
    client = _client(db, test_user)
    response = client.post("/loans", json=_payload(tna="36", tea="1"))
    assert response.status_code == 422


def test_create_validates_the_mode_specific_fields(db, test_user):
    client = _client(db, test_user)

    new_without_principal = _payload()
    new_without_principal.pop("principal")
    assert client.post("/loans", json=new_without_principal).status_code == 422

    started_missing_balance = {
        "type": "personal",
        "entity": "Banco",
        "unit": "ARS",
        "paid_installments": 2,
        "remaining_installments": 10,
        "next_due_date": "2026-02-10",
        "tna": "0",
        "tea": "0",
    }
    assert client.post("/loans", json=started_missing_balance).status_code == 422

    started_with_bad_total = {
        **started_missing_balance,
        "current_balance": "100000",
        "term_total": 99,
    }
    assert client.post("/loans", json=started_with_bad_total).status_code == 422
    assert client.post("/loans", json=_payload(entity="  ")).status_code == 422


def test_update_entity_and_balance_recalculates_only_future_installments(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    first = client.get(f"/loans/{loan_id}/schedule").json()["installments"][0]
    response = client.put(
        f"/loans/{loan_id}",
        json={"entity": "Banco Nuevo", "current_balance": "500000"},
    )

    assert response.status_code == 200, response.text
    assert response.json()["entity"] == "Banco Nuevo"
    pending = client.get(f"/loans/{loan_id}/schedule").json()["installments"]
    assert pending[0]["number"] == first["number"]
    assert pending[0]["amount"] == pytest.approx(41666.67)
    assert pending[-1]["balance"] == 0


def test_update_with_inconsistent_tna_is_rejected(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    response = client.put(f"/loans/{loan_id}", json={"tna": "36"})

    assert response.status_code == 422


def test_pay_prepayment_and_cancel_flow(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    paid = client.post(
        f"/loans/{loan_id}/installments/1/pay",
        json={"paid_at": "2026-01-10", "paid_amount": "83333.33"},
    )
    assert paid.status_code == 200, paid.text
    assert paid.json()["paid_installments"] == 1
    assert paid.json()["next_due_date"] == "2026-02-10"

    duplicate = client.post(f"/loans/{loan_id}/installments/1/pay")
    assert duplicate.status_code == 400

    prepayment = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "100000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert prepayment.status_code == 201, prepayment.text
    body = prepayment.json()
    assert body["loan"]["current_balance"] == pytest.approx(paid.json()["current_balance"] - 100000)
    assert body["prepayment"]["fee"] == pytest.approx(3630.0)
    assert body["prepayment"]["strategy"] == "reduce_term"
    assert body["prepayment"]["impact"]["remaining_installments_before"] == 11
    assert body["prepayment"]["impact"]["remaining_installments_after"] == 10
    assert body["prepayment"]["impact"]["balance_before"] == pytest.approx(
        paid.json()["current_balance"]
    )
    assert body["prepayment"]["impact"]["balance_after"] == pytest.approx(
        paid.json()["current_balance"] - 100000
    )
    assert body["installments"] is not None

    canceled = client.post(f"/loans/{loan_id}/cancel", json={"notes": "Manual"})
    assert canceled.status_code == 200, canceled.text
    assert canceled.json()["status"] == "canceled"
    statuses = [
        row["status"] for row in client.get(f"/loans/{loan_id}/schedule").json()["installments"]
    ]
    assert statuses[0] == "paid"
    assert all(status == "canceled" for status in statuses[1:])


def test_edit_and_delete_prepayment_endpoint_replays_and_restores_loan(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))
    created = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "100000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert created.status_code == 201, created.text
    prepayment_id = created.json()["prepayment"]["id"]

    edited = client.put(
        f"/loans/{loan_id}/prepayments/{prepayment_id}",
        json={"amount": "250000", "date": "2026-01-20", "notes": "Corregido"},
    )
    assert edited.status_code == 200, edited.text
    edited_body = edited.json()
    assert edited_body["prepayment"]["amount"] == pytest.approx(250000.0)
    assert edited_body["prepayment"]["notes"] == "Corregido"
    assert edited_body["loan"]["current_balance"] == pytest.approx(1000000.0 - 250000.0)
    assert edited_body["prepayment"]["fee"] == pytest.approx(250000.0 * 0.0363)

    rejected = client.put(
        f"/loans/{loan_id}/prepayments/{prepayment_id}",
        json={"amount": "999999999"},
    )
    assert rejected.status_code == 422

    deleted = client.delete(f"/loans/{loan_id}/prepayments/{prepayment_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"ok": True}
    assert client.get(f"/loans/{loan_id}/prepayments").json() == []
    loan = client.get(f"/loans/{loan_id}").json()
    assert loan["current_balance"] == pytest.approx(1000000.0)
    assert loan["status"] == "active"
    assert loan["remaining_installments"] == 12


def test_list_and_preview_prepayments_without_persisting_the_preview(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    created = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "100000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert created.status_code == 201, created.text

    listed = client.get(f"/loans/{loan_id}/prepayments")
    assert listed.status_code == 200, listed.text
    assert len(listed.json()) == 1
    assert listed.json()[0]["amount"] == pytest.approx(100000.0)
    assert listed.json()[0]["date"] == "2026-01-15"

    preview = client.post(
        f"/loans/{loan_id}/prepayments/preview",
        json={"amount": "50000", "unit": "ARS", "date": "2026-01-20"},
    )
    assert preview.status_code == 200, preview.text
    body = preview.json()
    assert body["new_balance"] == pytest.approx(850000.0)
    assert body["installments"]
    assert body["amount"] == pytest.approx(50000.0)

    assert len(client.get(f"/loans/{loan_id}/prepayments").json()) == 1

    rejected = client.post(
        f"/loans/{loan_id}/prepayments/preview",
        json={"amount": "999999999", "unit": "ARS", "date": "2026-01-20"},
    )
    assert rejected.status_code == 422


def test_full_prepayment_closes_the_loan(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    response = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "1000000", "unit": "ARS", "date": "2026-01-15"},
    )

    assert response.status_code == 201, response.text
    assert response.json()["loan"]["status"] == "paid_off"
    assert response.json()["prepayment"]["strategy"] == "reduce_term"
    assert response.json()["prepayment"]["impact"]["remaining_installments_after"] == 0
    assert response.json()["prepayment"]["impact"]["balance_after"] == pytest.approx(0.0)
    assert all(row["status"] == "canceled" for row in response.json()["installments"])


def test_status_filter(db, test_user):
    client = _client(db, test_user)
    first = _loan_id(client.post("/loans", json=_payload()))
    second = _loan_id(client.post("/loans", json=_payload()))
    client.post(f"/loans/{second}/cancel")

    active = client.get("/loans", params={"status": "active"}).json()
    canceled = client.get("/loans", params={"status": "canceled"}).json()

    assert [row["id"] for row in active] == [first]
    assert [row["id"] for row in canceled] == [second]


def test_owner_can_delete_any_loan_and_related_history_is_removed(db, test_user):
    from app.models import Loan, LoanInstallment, LoanPrepayment, LoanScheduleSnapshot

    client = _client(db, test_user)
    loan_id = _loan_id(client.post("/loans", json=_payload()))

    paid = client.post(f"/loans/{loan_id}/installments/1/pay", json={})
    assert paid.status_code == 200, paid.text
    prepayment = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "100000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert prepayment.status_code == 201, prepayment.text
    assert db.query(LoanInstallment).filter(LoanInstallment.loan_id == loan_id).count() > 0
    assert db.query(LoanPrepayment).filter(LoanPrepayment.loan_id == loan_id).count() == 1
    assert (
        db.query(LoanScheduleSnapshot).filter(LoanScheduleSnapshot.loan_id == loan_id).count() > 0
    )

    deleted = client.delete(f"/loans/{loan_id}")
    assert deleted.status_code == 200, deleted.text
    assert deleted.json() == {"ok": True}
    assert db.query(Loan).filter(Loan.id == loan_id).first() is None
    assert db.query(LoanInstallment).filter(LoanInstallment.loan_id == loan_id).count() == 0
    assert db.query(LoanPrepayment).filter(LoanPrepayment.loan_id == loan_id).count() == 0
    assert (
        db.query(LoanScheduleSnapshot).filter(LoanScheduleSnapshot.loan_id == loan_id).count() == 0
    )
    assert client.get(f"/loans/{loan_id}").status_code == 404
    assert client.delete(f"/loans/{loan_id}").status_code == 404

    canceled_id = _loan_id(client.post("/loans", json=_payload()))
    assert client.post(f"/loans/{canceled_id}/cancel").status_code == 200
    canceled_deleted = client.delete(f"/loans/{canceled_id}")
    assert canceled_deleted.status_code == 200
    assert canceled_deleted.json() == {"ok": True}


def test_foreign_loan_is_hidden_and_mutations_return_404(db):
    owner = _user(db, "owner-loans@example.com", "Owner")
    other = _user(db, "other-loans@example.com", "Other")
    owner_client = _client(db, owner)
    loan_id = _loan_id(owner_client.post("/loans", json=_payload()))
    prepayment = owner_client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "1000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert prepayment.status_code == 201, prepayment.text
    prepayment_id = prepayment.json()["prepayment"]["id"]

    other_client = _client(db, other)
    assert loan_id not in [row["id"] for row in other_client.get("/loans").json()]
    assert other_client.get(f"/loans/{loan_id}").status_code == 404
    assert other_client.get(f"/loans/{loan_id}/schedule").status_code == 404
    assert other_client.get(f"/loans/{loan_id}/projection").status_code == 404
    assert (
        other_client.patch(
            f"/loans/{loan_id}/installments/next", json={"amount": "1000"}
        ).status_code
        == 404
    )
    assert other_client.get(f"/loans/{loan_id}/prepayments").status_code == 404
    assert (
        other_client.put(
            f"/loans/{loan_id}/prepayments/{prepayment_id}",
            json={"amount": "2000"},
        ).status_code
        == 404
    )
    assert other_client.delete(f"/loans/{loan_id}/prepayments/{prepayment_id}").status_code == 404
    assert (
        other_client.post(
            f"/loans/{loan_id}/prepayments/preview",
            json={"amount": "1000", "unit": "ARS"},
        ).status_code
        == 404
    )
    assert other_client.put(f"/loans/{loan_id}", json={"notes": "x"}).status_code == 404
    assert other_client.delete(f"/loans/{loan_id}").status_code == 404
    assert other_client.post(f"/loans/{loan_id}/installments/1/pay").status_code == 404
    assert (
        other_client.post(
            f"/loans/{loan_id}/prepayments",
            json={"amount": "1000", "unit": "ARS"},
        ).status_code
        == 404
    )
    assert other_client.post(f"/loans/{loan_id}/cancel").status_code == 404


def test_accepted_group_member_can_read_but_not_write(db):
    owner = _user(db, "group-owner@example.com", "Group Owner")
    member = _user(db, "group-member@example.com", "Group Member")
    pending = _user(db, "group-pending@example.com", "Pending Member")
    group = Group(name="Familia", created_by=owner.id)
    db.add(group)
    db.flush()
    for user, status, role in (
        (owner, "accepted", "owner"),
        (member, "accepted", "member"),
        (pending, "pending", "member"),
    ):
        db.add(
            GroupMember(
                group_id=group.id,
                user_id=user.id,
                status=status,
                role=role,
            )
        )
    db.flush()

    owner_client = _client(db, owner)
    loan_id = _loan_id(owner_client.post("/loans", json=_payload()))
    prepayment = owner_client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "1000", "unit": "ARS", "date": "2026-01-15"},
    )
    assert prepayment.status_code == 201, prepayment.text
    prepayment_id = prepayment.json()["prepayment"]["id"]

    member_client = _client(db, member)
    listed = member_client.get("/loans").json()
    assert [row["id"] for row in listed] == [loan_id]
    assert listed[0]["user_name"] == "Group Owner"
    assert member_client.get(f"/loans/{loan_id}").status_code == 200
    assert member_client.get(f"/loans/{loan_id}/schedule").status_code == 200
    assert member_client.get(f"/loans/{loan_id}/projection").status_code == 200
    prepayments = member_client.get(f"/loans/{loan_id}/prepayments")
    assert prepayments.status_code == 200
    assert [row["id"] for row in prepayments.json()] == [prepayment_id]
    assert (
        member_client.put(
            f"/loans/{loan_id}/prepayments/{prepayment_id}",
            json={"amount": "2000"},
        ).status_code
        == 404
    )
    assert member_client.delete(f"/loans/{loan_id}/prepayments/{prepayment_id}").status_code == 404
    assert (
        member_client.patch(
            f"/loans/{loan_id}/installments/next", json={"amount": "1000"}
        ).status_code
        == 404
    )
    assert (
        member_client.post(
            f"/loans/{loan_id}/prepayments/preview",
            json={"amount": "1000", "unit": "ARS"},
        ).status_code
        == 200
    )
    assert (
        member_client.post(
            f"/loans/{loan_id}/prepayments",
            json={"amount": "1000", "unit": "ARS"},
        ).status_code
        == 404
    )
    assert member_client.put(f"/loans/{loan_id}", json={"notes": "x"}).status_code == 404
    assert member_client.delete(f"/loans/{loan_id}").status_code == 404
    assert member_client.post(f"/loans/{loan_id}/cancel").status_code == 404

    pending_client = _client(db, pending)
    assert pending_client.get("/loans").json() == []
    assert pending_client.get(f"/loans/{loan_id}").status_code == 404


def test_uva_response_uses_cached_rate(db, test_user):
    db.query(UvaRate).delete()
    db.add(UvaRate(date=date(2026, 1, 1), value=Decimal("2000.000000"), source="BCRA"))
    db.flush()
    client = _client(db, test_user)

    response = client.post(
        "/loans",
        json=_payload(unit="UVA", principal="35000"),
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["uva_value"] == 2000.0
    assert body["uva_date"] == "2026-01-01"
    assert body["current_balance_ars"] == pytest.approx(70000000.0)
    schedule = client.get(f"/loans/{body['id']}/schedule").json()
    assert schedule["uva_value"] == 2000.0
    assert schedule["installments"][0]["amount_ars"] == pytest.approx(
        schedule["installments"][0]["amount"] * 2000
    )


def test_started_uva_loan_keeps_original_and_current_balance_in_uva(db, test_user):
    db.query(UvaRate).delete()
    db.add(UvaRate(date=date(2026, 1, 1), value=Decimal("2000.000000"), source="BCRA"))
    db.flush()
    client = _client(db, test_user)

    response = client.post(
        "/loans",
        json={
            "type": "hipotecario",
            "entity": "Banco Nación",
            "unit": "UVA",
            "paid_installments": 12,
            "principal": "35000",
            "current_balance": "34214.88",
            "remaining_installments": 228,
            "next_due_date": "2026-12-10",
            "tna": "7.5",
            "tea": str(expected_tea(Decimal("7.5"))),
        },
    )

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["principal"] == 35000.0
    assert body["current_balance"] == 34214.88
    assert body["current_balance_ars"] == pytest.approx(68429760.0)


def test_loan_encrypts_entity_and_notes(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(
        client.post(
            "/loans",
            json=_payload(entity="  Banco Secreto  ", notes="Nota privada"),
        )
    )

    row = db.query(Loan).filter(Loan.id == loan_id).one()
    assert row.entity == "Banco Secreto"
    assert row.notes == "Nota privada"
    assert row.entity_hmac is not None
    assert row.entity_hmac != "banco secreto"


def test_projection_endpoint_returns_contractual_and_actual_series(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(
        client.post(
            "/loans",
            json=_payload(
                principal="1000000",
                term_total=36,
                first_due_date=str(add_months(date.today(), 1)),
                tna="50",
                tea=str(expected_tea(Decimal("50"))),
            ),
        )
    )

    response = client.get(f"/loans/{loan_id}/projection")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["unit"] == "ARS"
    assert body["monthly_extra"] == 0.0
    assert body["snapshot"]["confidence"] == "exact"
    assert body["contractual"]["points"]
    assert body["actual"]["history"]
    assert body["actual"]["future"]
    assert body["contractual"]["end_date"] == body["actual"]["end_date"]

    payment = body["contractual"]["payment"]
    planned = client.get(f"/loans/{loan_id}/projection", params={"monthly_extra": str(payment)})
    assert planned.status_code == 200, planned.text
    planned_body = planned.json()
    assert planned_body["monthly_extra"] == pytest.approx(payment)
    assert planned_body["actual"]["end_date"] == body["contractual"]["end_date"]
    assert planned_body["plan"]["end_date"] < body["contractual"]["end_date"]
    assert (
        planned_body["plan"]["remaining_installments"]
        < body["contractual"]["remaining_installments"]
    )


def test_prepayments_default_to_reduce_term_and_report_the_new_term(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(
        client.post(
            "/loans",
            json=_payload(
                principal="1000000",
                term_total=36,
                first_due_date=str(add_months(date.today(), 1)),
                tna="50",
                tea=str(expected_tea(Decimal("50"))),
            ),
        )
    )

    preview = client.post(
        f"/loans/{loan_id}/prepayments/preview",
        json={"amount": "300000", "unit": "ARS", "date": str(date.today())},
    )
    assert preview.status_code == 200, preview.text
    preview_body = preview.json()
    assert preview_body["strategy"] == "reduce_term"
    assert preview_body["new_term_total"] < 36
    assert preview_body["term_reduction"] > 0
    assert preview_body["end_date"] is not None

    created = client.post(
        f"/loans/{loan_id}/prepayments",
        json={"amount": "300000", "unit": "ARS", "date": str(date.today())},
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["prepayment"]["strategy"] == "reduce_term"
    assert body["loan"]["term_total"] == preview_body["new_term_total"]
    assert body["loan"]["term_total"] < 36
    assert body["loan"]["contract_term_total"] == 36
    assert body["loan"]["current_balance"] == pytest.approx(700000.0)


def test_update_next_installment_recalculates_following_coupons(db, test_user):
    client = _client(db, test_user)
    loan_id = _loan_id(
        client.post(
            "/loans",
            json=_payload(
                principal="1000000",
                term_total=12,
                first_due_date=str(add_months(date.today(), 1)),
                tna="36",
                tea=str(expected_tea(Decimal("36"))),
            ),
        )
    )
    schedule = client.get(f"/loans/{loan_id}/schedule").json()["installments"]
    first = schedule[0]
    second_before = schedule[1]
    new_amount = first["amount"] + 50_000

    response = client.patch(f"/loans/{loan_id}/installments/next", json={"amount": str(new_amount)})

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["loan"]["current_balance"] == pytest.approx(first["balance"] + first["capital"])
    assert body["loan"]["term_total"] == 12
    assert body["installments"][0]["amount"] == pytest.approx(new_amount)
    assert body["installments"][0]["interest"] == pytest.approx(first["interest"])
    assert body["installments"][1]["amount"] != pytest.approx(second_before["amount"])

    rejected = client.patch(
        f"/loans/{loan_id}/installments/next", json={"amount": str(first["interest"])}
    )
    assert rejected.status_code == 422
