"""encrypt legacy plaintext broker credentials in settings

Encryption was added on write in c9eaa58, but rows written before that stayed
plaintext and the ad-hoc backfill script was later removed. The admin settings
endpoint exposed those rows as-is. This revision encrypts them in place with
the app key, idempotently, and never decrypts.

It is a no-op when there is nothing to encrypt (fresh databases and the
anonymized fixture, whose settings table is emptied). If there are plaintext
credentials and the migration job did not receive ENCRYPTION_KEY or SECRET_KEY,
it fails closed instead of encrypting with Alembic's placeholder key.

Revision ID: 000000000011
Revises: 000000000010
Create Date: 2026-12-13
"""

import os
from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op
from app.services.encryption import encrypt_value, is_encrypted
from app.services.investment_settings import is_sensitive_setting_key

revision: str = "000000000011"
down_revision: str | Sequence[str] | None = "000000000010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Mirrors the default in alembic/env.py. Encrypting with this key would make
# the rows unreadable by the application.
ALEMBIC_PLACEHOLDER_SECRET = "alembic-placeholder-key-that-is-at-least-32-chars!"


def _has_encryption_key() -> bool:
    if os.getenv("ENCRYPTION_KEY"):
        return True
    secret = os.getenv("SECRET_KEY", "")
    return len(secret) >= 32 and secret != ALEMBIC_PLACEHOLDER_SECRET


def upgrade() -> None:
    connection = op.get_bind()
    rows = connection.execute(sa.text("SELECT key, value FROM settings")).fetchall()
    pending = [
        (key, value)
        for key, value in rows
        if value and is_sensitive_setting_key(key) and not is_encrypted(value)
    ]
    if not pending:
        return
    if not _has_encryption_key():
        raise RuntimeError(
            "Hay credenciales en texto plano y la migración no recibió ENCRYPTION_KEY ni SECRET_KEY"
        )
    for key, value in pending:
        connection.execute(
            sa.text("UPDATE settings SET value = :value WHERE key = :key"),
            {"key": key, "value": encrypt_value(value)},
        )


def downgrade() -> None:
    """No se revierte: descifrar volvería a exponer las credenciales."""
    pass
