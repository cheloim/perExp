"""persist the before/after impact of loan prepayments

Idempotent like the previous revisions: the baseline creates the current
models, so a fresh database already has these columns. Nullable columns keep
prepayments created before this revision working; the report only renders the
impact when the snapshot exists.

Revision ID: 000000000010
Revises: 000000000009
Create Date: 2026-12-11
"""

from collections.abc import Sequence

from alembic import op

revision: str = "000000000010"
down_revision: str | Sequence[str] | None = "000000000009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

MONEY_COLUMNS = (
    "balance_before",
    "balance_after",
    "payment_before",
    "payment_after",
    "next_interest_before",
    "next_interest_after",
    "interest_saved_next_period",
    "total_interest_saved",
)
INTEGER_COLUMNS = (
    "remaining_installments_before",
    "remaining_installments_after",
)


def upgrade() -> None:
    for column in MONEY_COLUMNS:
        op.execute(
            f"ALTER TABLE loan_prepayments ADD COLUMN IF NOT EXISTS {column} NUMERIC(16, 2)"
        )
    for column in INTEGER_COLUMNS:
        op.execute(
            f"ALTER TABLE loan_prepayments ADD COLUMN IF NOT EXISTS {column} INTEGER"
        )
    op.execute(
        "ALTER TABLE loan_prepayments ADD COLUMN IF NOT EXISTS uva_value NUMERIC(12, 6)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE loan_prepayments DROP COLUMN IF EXISTS uva_value")
    for column in reversed(INTEGER_COLUMNS):
        op.execute(f"ALTER TABLE loan_prepayments DROP COLUMN IF EXISTS {column}")
    for column in reversed(MONEY_COLUMNS):
        op.execute(f"ALTER TABLE loan_prepayments DROP COLUMN IF EXISTS {column}")
