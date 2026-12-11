"""persist the before/after impact of loan prepayments

Nullable columns: prepayments created before this revision keep working, and
the report only renders the impact when the snapshot exists.

Revision ID: 000000000009
Revises: 000000000008
Create Date: 2026-12-11
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "000000000009"
down_revision: str | Sequence[str] | None = "000000000008"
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
        op.add_column("loan_prepayments", sa.Column(column, sa.Numeric(16, 2), nullable=True))
    for column in INTEGER_COLUMNS:
        op.add_column("loan_prepayments", sa.Column(column, sa.Integer(), nullable=True))
    op.add_column(
        "loan_prepayments",
        sa.Column("uva_value", sa.Numeric(12, 6), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("loan_prepayments", "uva_value")
    for column in reversed(INTEGER_COLUMNS):
        op.drop_column("loan_prepayments", column)
    for column in reversed(MONEY_COLUMNS):
        op.drop_column("loan_prepayments", column)
