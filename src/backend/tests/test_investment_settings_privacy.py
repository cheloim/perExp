"""Investment credentials must never be readable through the API.

The settings table stores broker credentials encrypted at rest. The admin
panel and the investments settings endpoint used to expose them anyway: the
admin endpoint returned the raw column and the user endpoint decrypted the
values for the browser. These tests pin the contract: only configuration
status and non-sensitive preferences leave the backend.
"""

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.database import get_db
from app.models import Setting, User
from app.services.auth import get_current_user, get_password_hash
from app.services.encryption import encrypt_value, is_encrypted
from app.services.investment_settings import get_setting, set_setting
from main import app

PLAINTEXT_PPI_KEY = "legacy-plaintext-ppi-key"
PPI_SECRET = "encrypted-ppi-secret"
IOL_PASSWORD = "encrypted-iol-password"


def _make_user(db, email: str, *, is_admin: bool = False) -> User:
    user = User(
        email=email,
        full_name=email,
        hashed_password=get_password_hash("test-password-123"),
        email_verified=True,
        is_admin=is_admin,
    )
    db.add(user)
    db.flush()
    return user


@pytest.fixture
def settings_fixture(db):
    admin = _make_user(db, "admin@example.com", is_admin=True)
    client = _make_user(db, "client@example.com")
    other = _make_user(db, "other@example.com")

    db.add_all(
        [
            # Legacy row written before encryption existed: still plaintext.
            Setting(key=f"{client.id}:ppi_api_key", value=PLAINTEXT_PPI_KEY),
            Setting(key=f"{client.id}:ppi_api_secret", value=encrypt_value(PPI_SECRET)),
            Setting(key=f"{client.id}:iol_username", value="client@example.com"),
            Setting(key=f"{client.id}:iol_password", value=encrypt_value(IOL_PASSWORD)),
            Setting(key=f"{client.id}:weekly_summary_enabled", value="false"),
            # A future encrypted key that is not in SENSITIVE_KEYS yet.
            Setting(key=f"{client.id}:future_secret", value=encrypt_value("future-secret")),
            Setting(key=f"{other.id}:ppi_api_key", value="other-client-key"),
            Setting(key="flag:weekly_summary_enabled", value="on"),
            Setting(key="task_last_run:investments", value="2026-12-13T00:00:00"),
            Setting(key="task_last_run:refresh-tokens", value="2026-12-13T00:00:00"),
        ]
    )
    db.flush()
    app.dependency_overrides[get_db] = lambda: db
    try:
        yield SimpleNamespace(admin=admin, client=client, other=other)
    finally:
        app.dependency_overrides.clear()


def _as(user: User) -> TestClient:
    app.dependency_overrides[get_current_user] = lambda: user
    return TestClient(app)


def test_user_settings_never_return_broker_credentials(settings_fixture):
    client = _as(settings_fixture.client)

    response = client.get("/settings")

    assert response.status_code == 200
    body = response.json()
    assert body["weekly_summary_enabled"] == "false"
    assert body["iol_configured"] is True
    assert body["ppi_configured"] is True
    assert "ppi_api_key" not in body
    assert "ppi_api_secret" not in body
    assert "iol_username" not in body
    assert "iol_password" not in body
    assert PLAINTEXT_PPI_KEY not in response.text
    assert PPI_SECRET not in response.text
    assert IOL_PASSWORD not in response.text


def test_admin_settings_never_return_broker_credentials(settings_fixture):
    admin = _as(settings_fixture.admin)

    response = admin.get("/admin/system/settings")

    assert response.status_code == 200
    settings = {row["key"]: row["value"] for row in response.json()["settings"]}
    client_id = settings_fixture.client.id
    other_id = settings_fixture.other.id
    assert f"{client_id}:ppi_api_key" not in settings
    assert f"{client_id}:ppi_api_secret" not in settings
    assert f"{client_id}:iol_username" not in settings
    assert f"{client_id}:iol_password" not in settings
    assert f"{client_id}:future_secret" not in settings
    assert f"{other_id}:ppi_api_key" not in settings
    assert "flag:weekly_summary_enabled" in settings
    assert "task_last_run:investments" in settings
    assert "task_last_run:refresh-tokens" in settings
    assert PLAINTEXT_PPI_KEY not in response.text
    assert PPI_SECRET not in response.text
    assert IOL_PASSWORD not in response.text
    assert "other-client-key" not in response.text


def test_admin_cannot_write_broker_credentials_raw(settings_fixture, db):
    admin = _as(settings_fixture.admin)
    key = f"{settings_fixture.client.id}:ppi_api_key"

    response = admin.put("/admin/system/settings", json={"key": key, "value": "new-key"})

    assert response.status_code == 400
    row = db.query(Setting).filter(Setting.key == key).one()
    assert row.value == PLAINTEXT_PPI_KEY


def test_setting_service_encrypts_on_write(settings_fixture, db):
    set_setting(db, "ppi_api_key", "fresh-key", user_id=settings_fixture.client.id)

    row = db.query(Setting).filter(Setting.key == f"{settings_fixture.client.id}:ppi_api_key").one()
    assert row.value != "fresh-key"
    assert is_encrypted(row.value)
    assert get_setting(db, "ppi_api_key", user_id=settings_fixture.client.id) == "fresh-key"


def test_legacy_plaintext_setting_is_still_usable(settings_fixture, db):
    value = get_setting(db, "ppi_api_key", user_id=settings_fixture.client.id)

    assert value == PLAINTEXT_PPI_KEY
