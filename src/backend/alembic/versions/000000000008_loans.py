"""loans domain: loans, installments, prepayments and UVA cache

Creates the four tables that back the loans feature. The baseline revision
bootstraps from the current models, so every statement is idempotent: applying
this revision on a database created after the models already include loans is
a no-op, while an older production database gets the full schema.

Revision ID: 000000000008
Revises: 000000000007
Create Date: 2026-12-07
"""

from collections.abc import Sequence

from alembic import op

revision: str = "000000000008"
down_revision: str | Sequence[str] | None = "000000000007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS loans (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            type VARCHAR(20) NOT NULL,
            entity VARCHAR NOT NULL,
            entity_hmac VARCHAR(64),
            unit VARCHAR(3) NOT NULL,
            principal NUMERIC(16, 2),
            current_balance NUMERIC(16, 2) NOT NULL,
            tna NUMERIC(7, 4) NOT NULL,
            tea NUMERIC(7, 4) NOT NULL,
            term_total INTEGER NOT NULL,
            paid_installments INTEGER NOT NULL DEFAULT 0,
            start_date DATE NOT NULL,
            next_due_date DATE NOT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'active',
            fee_rate NUMERIC(5, 4) NOT NULL DEFAULT 0.0363,
            notes VARCHAR NOT NULL DEFAULT '',
            created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT now(),
            updated_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_loans_id ON loans (id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_loans_user_id ON loans (user_id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_loans_status ON loans (status)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_loans_next_due_date ON loans (next_due_date)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_loans_entity_hmac ON loans (entity_hmac)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS loan_installments (
            id SERIAL PRIMARY KEY,
            loan_id INTEGER NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
            number INTEGER NOT NULL,
            due_date DATE NOT NULL,
            amount NUMERIC(16, 2) NOT NULL,
            capital NUMERIC(16, 2) NOT NULL,
            interest NUMERIC(16, 2) NOT NULL,
            balance NUMERIC(16, 2) NOT NULL,
            status VARCHAR(12) NOT NULL DEFAULT 'pending',
            paid_at TIMESTAMP WITHOUT TIME ZONE,
            paid_amount NUMERIC(16, 2),
            paid_amount_ars NUMERIC(16, 2),
            CONSTRAINT uq_loan_installments_loan_number UNIQUE (loan_id, number)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_loan_installments_id ON loan_installments (id)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_installments_loan_id ON loan_installments (loan_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_installments_status ON loan_installments (status)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_installments_due_date ON loan_installments (due_date)"
    )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS loan_prepayments (
            id SERIAL PRIMARY KEY,
            loan_id INTEGER NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
            date DATE NOT NULL,
            amount NUMERIC(16, 2) NOT NULL,
            amount_ars NUMERIC(16, 2),
            fee NUMERIC(16, 2) NOT NULL DEFAULT 0,
            strategy VARCHAR(20) NOT NULL DEFAULT 'reduce_installment',
            notes VARCHAR NOT NULL DEFAULT '',
            created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_loan_prepayments_id ON loan_prepayments (id)")
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_prepayments_loan_id ON loan_prepayments (loan_id)"
    )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS uva_rates (
            id SERIAL PRIMARY KEY,
            date DATE NOT NULL,
            value NUMERIC(12, 6) NOT NULL,
            source VARCHAR(20) NOT NULL DEFAULT 'BCRA',
            fetched_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT uq_uva_rates_date UNIQUE (date)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_uva_rates_id ON uva_rates (id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS loan_prepayments")
    op.execute("DROP TABLE IF EXISTS loan_installments")
    op.execute("DROP TABLE IF EXISTS loans")
    op.execute("DROP TABLE IF EXISTS uva_rates")
