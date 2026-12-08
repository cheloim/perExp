"""UVA client, cache, endpoint and monthly task tests (no real network)."""

import os
from datetime import date
from decimal import Decimal

os.environ.setdefault("SECRET_KEY", "test-secret-key-for-ci-that-is-at-least-32-chars")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import sessionmaker

from app.database import get_db
from app.models import User, UvaRate
from app.services import loans
from app.services.auth import get_current_user, get_password_hash
from app.tasks import uva_rates as uva_task
from main import app


class _FakeResponse:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        return None

    def json(self):
        return self._payload


def _user(db) -> User:
    user = User(
        email="uva-tests@example.com",
        full_name="UVA Tester",
        hashed_password=get_password_hash("testpassword"),
        email_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def _client(db, user) -> TestClient:
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def test_parse_v4_and_legacy_bcra_payloads():
    v4 = {
        "results": [
            {
                "idVariable": 31,
                "detalle": [
                    {"fecha": "2026-12-15", "valor": 2245.53},
                    {"fecha": "2026-12-14", "valor": 2240.65},
                ],
            }
        ]
    }
    legacy = {"results": [{"fecha": "2026-12-14", "valor": "2240.65"}]}

    assert loans.parse_bcra_uva(v4) == {
        "date": date(2026, 12, 15),
        "value": Decimal("2245.530000"),
        "source": "BCRA",
    }
    assert loans.parse_bcra_uva(legacy)["value"] == Decimal("2240.650000")
    assert loans.parse_bcra_uva({"results": []}) is None


def test_fetch_bcra_uva_reads_variable_31(monkeypatch):
    seen = {}

    def fake_get(url, timeout):
        seen["url"] = url
        seen["timeout"] = timeout
        return _FakeResponse(
            {"results": [{"detalle": [{"fecha": "2026-12-15", "valor": 2245.53}]}]}
        )

    monkeypatch.setattr(loans.requests, "get", fake_get)

    data = loans.fetch_bcra_uva()

    assert data["value"] == Decimal("2245.530000")
    assert "monetarias/31" in seen["url"]
    assert seen["timeout"] == loans.UVA_FETCH_TIMEOUT


def test_fetch_bcra_uva_returns_none_on_network_error(monkeypatch):
    def fake_get(url, timeout):
        raise ConnectionError("sin red")

    monkeypatch.setattr(loans.requests, "get", fake_get)
    assert loans.fetch_bcra_uva() is None


def test_cached_rate_wins_without_calling_bcra(db, monkeypatch):
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2229.300000"), source="BCRA"))
    db.flush()
    monkeypatch.setattr(
        loans, "fetch_bcra_uva", lambda: (_ for _ in ()).throw(AssertionError("no fetch"))
    )

    row = loans.get_uva_rate(db)

    assert row.date == date(2026, 12, 5)
    assert row.value == Decimal("2229.300000")


def test_missing_cache_fetches_and_persists(db, monkeypatch):
    monkeypatch.setattr(
        loans,
        "fetch_bcra_uva",
        lambda: {
            "date": date(2026, 12, 15),
            "value": Decimal("2245.530000"),
            "source": "BCRA",
        },
    )

    row = loans.get_uva_rate(db)

    assert row.date == date(2026, 12, 15)
    stored = db.query(UvaRate).filter(UvaRate.date == date(2026, 12, 15)).one()
    assert stored.value == Decimal("2245.530000")


def test_missing_cache_and_failed_fetch_is_503(db, monkeypatch):
    monkeypatch.setattr(loans, "fetch_bcra_uva", lambda: None)

    with pytest.raises(Exception) as exc:
        loans.get_uva_rate(db)
    assert getattr(exc.value, "status_code", None) == 503


@pytest.fixture(autouse=True)
def _clear_overrides():
    yield
    app.dependency_overrides.clear()


@pytest.fixture(autouse=True)
def _clean_uva_cache(db):
    """Committed UVA rows survive the per-test rollback; isolate them."""
    db.query(UvaRate).delete()
    db.commit()
    yield
    db.query(UvaRate).delete()
    db.commit()


def test_bootstrap_populates_an_empty_cache(db, monkeypatch):
    monkeypatch.setattr(
        loans,
        "fetch_bcra_uva",
        lambda: {
            "date": date(2026, 12, 15),
            "value": Decimal("2245.530000"),
            "source": "BCRA",
        },
    )

    loans.ensure_uva_rate_cached(db)

    stored = db.query(UvaRate).filter(UvaRate.date == date(2026, 12, 15)).one()
    assert stored.value == Decimal("2245.530000")


def test_bootstrap_keeps_an_existing_cache(db, monkeypatch):
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2229.300000"), source="BCRA"))
    db.flush()
    monkeypatch.setattr(
        loans, "fetch_bcra_uva", lambda: (_ for _ in ()).throw(AssertionError("no fetch"))
    )

    loans.ensure_uva_rate_cached(db)

    assert db.query(UvaRate).count() == 1


def test_admin_can_refresh_the_uva_cache(db, monkeypatch):
    admin = _user(db)
    admin.is_admin = True
    db.flush()
    monkeypatch.setattr(
        loans,
        "fetch_bcra_uva",
        lambda: {
            "date": date(2026, 12, 15),
            "value": Decimal("2245.530000"),
            "source": "BCRA",
        },
    )
    client = _client(db, admin)

    response = client.post("/admin/system/uva/refresh")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["refreshed"] is True
    assert body["value"] == 2245.53
    assert body["date"] == "2026-12-15"
    assert db.query(UvaRate).filter(UvaRate.date == date(2026, 12, 15)).count() == 1


def test_non_admin_cannot_refresh_the_uva_cache(db):
    user = _user(db)
    client = _client(db, user)

    response = client.post("/admin/system/uva/refresh")

    assert response.status_code == 403


def test_refresh_keeps_the_cached_value_when_bcra_fails(db, monkeypatch):
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2229.300000"), source="BCRA"))
    db.flush()
    monkeypatch.setattr(loans, "fetch_bcra_uva", lambda: None)

    row = loans.refresh_uva_rate(db)

    assert row.date == date(2026, 12, 5)
    assert row.value == Decimal("2229.300000")


def test_uva_endpoint_returns_cached_value(db):
    user = _user(db)
    db.add(UvaRate(date=date(2026, 12, 5), value=Decimal("2229.300000"), source="BCRA"))
    db.flush()
    client = _client(db, user)

    response = client.get("/uva/rate")

    assert response.status_code == 200, response.text
    assert response.json() == {
        "date": "2026-12-05",
        "value": 2229.3,
        "source": "BCRA",
        "fetched_at": response.json()["fetched_at"],
    }


def test_uva_endpoint_fetches_once_when_cache_is_empty(db, monkeypatch):
    user = _user(db)
    monkeypatch.setattr(
        loans,
        "fetch_bcra_uva",
        lambda: {
            "date": date(2026, 12, 15),
            "value": Decimal("2245.530000"),
            "source": "BCRA",
        },
    )
    client = _client(db, user)

    response = client.get("/uva/rate")

    assert response.status_code == 200, response.text
    assert response.json()["value"] == 2245.53
    assert db.query(UvaRate).filter(UvaRate.date == date(2026, 12, 15)).count() == 1


def test_uva_endpoint_returns_503_without_cache_or_bcra(db, monkeypatch):
    user = _user(db)
    monkeypatch.setattr(loans, "fetch_bcra_uva", lambda: None)
    client = _client(db, user)

    response = client.get("/uva/rate")

    assert response.status_code == 503


def test_monthly_task_is_idempotent(engine, monkeypatch):
    Session = sessionmaker(bind=engine)
    target = date(2035, 1, 1)
    cleanup = Session()
    cleanup.query(UvaRate).filter(UvaRate.date == target).delete()
    cleanup.commit()
    cleanup.close()

    monkeypatch.setattr(uva_task, "SessionLocal", Session)
    monkeypatch.setattr(
        loans,
        "fetch_bcra_uva",
        lambda: {
            "date": target,
            "value": Decimal("3000.123456"),
            "source": "BCRA",
        },
    )

    first = uva_task.refresh_uva_rate()
    second = uva_task.refresh_uva_rate()

    check = Session()
    try:
        assert first["date"] == "2035-01-01"
        assert second["value"] == 3000.123456
        assert check.query(UvaRate).filter(UvaRate.date == target).count() == 1
    finally:
        check.query(UvaRate).filter(UvaRate.date == target).delete()
        check.commit()
        check.close()


def test_task_is_registered_in_the_monthly_schedule():
    from app.celery_app import celery_app

    entry = celery_app.conf.beat_schedule["refresh-uva-rate-monthly"]
    assert entry["task"] == "app.tasks.uva_rates.refresh_uva_rate"
    assert entry["schedule"].hour == {3}
    assert entry["schedule"].minute == {0}
    assert entry["schedule"].day_of_month == {1}
