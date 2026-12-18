"""monthly budget plan snapshots and manual 20% savings

Creates the four new tables and seeds the current-month snapshot for every
existing user from the legacy budget_groups / budgets / categories rows. The
legacy tables are left untouched for rollback. Every statement is idempotent:
the baseline creates the current models, so on a fresh database the tables
already exist and only the (empty) seeding step runs; repeating the revision
never duplicates rows or overwrites edited snapshot amounts.

Revision ID: 000000000012
Revises: 000000000011
Create Date: 2026-12-17
"""

from collections.abc import Sequence
from datetime import date

import sqlalchemy as sa

from alembic import op

revision: str = "000000000012"
down_revision: str | Sequence[str] | None = "000000000011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

GROUP_NAMES = ("necesidades", "gustos", "ahorro")
DISPLAY_NAMES = {
    "necesidades": "Necesidades",
    "gustos": "Gustos",
    "ahorro": "Ahorro",
}


def _map_category_group(raw: str | None) -> str:
    if raw == "gustos":
        return "gustos"
    if raw == "ahorro":
        return "gustos"
    return "necesidades"


def _create_tables() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS budget_plans (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            month VARCHAR(7) NOT NULL,
            currency VARCHAR(3) NOT NULL DEFAULT 'ARS',
            created_at TIMESTAMP WITHOUT TIME ZONE,
            updated_at TIMESTAMP WITHOUT TIME ZONE,
            CONSTRAINT uq_budget_plan_user_month UNIQUE (user_id, month)
        )
        """
    )
    op.execute("CREATE INDEX IF NOT EXISTS ix_budget_plans_id ON budget_plans (id)")
    op.execute("CREATE INDEX IF NOT EXISTS ix_budget_plans_user_id ON budget_plans (user_id)")

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS budget_plan_groups (
            id SERIAL PRIMARY KEY,
            plan_id INTEGER NOT NULL REFERENCES budget_plans (id) ON DELETE CASCADE,
            name VARCHAR(20) NOT NULL,
            display_name VARCHAR(50) NOT NULL,
            amount DOUBLE PRECISION DEFAULT 0,
            is_active BOOLEAN DEFAULT true,
            CONSTRAINT uq_budget_plan_group_plan_name UNIQUE (plan_id, name)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_plan_groups_id ON budget_plan_groups (id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_plan_groups_plan_id "
        "ON budget_plan_groups (plan_id)"
    )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS budget_plan_categories (
            id SERIAL PRIMARY KEY,
            plan_id INTEGER NOT NULL REFERENCES budget_plans (id) ON DELETE CASCADE,
            category_id INTEGER NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
            group_name VARCHAR(20) NOT NULL,
            amount DOUBLE PRECISION,
            alert_threshold DOUBLE PRECISION DEFAULT 0.80,
            alert_thresholds TEXT,
            rollover BOOLEAN DEFAULT false,
            is_active BOOLEAN DEFAULT true,
            CONSTRAINT uq_budget_plan_category_plan_category
                UNIQUE (plan_id, category_id)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_plan_categories_id "
        "ON budget_plan_categories (id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_plan_categories_plan_id "
        "ON budget_plan_categories (plan_id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_plan_categories_category_id "
        "ON budget_plan_categories (category_id)"
    )

    op.execute(
        """
        CREATE TABLE IF NOT EXISTS budget_savings_assignments (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
            date DATE NOT NULL,
            amount DOUBLE PRECISION NOT NULL,
            currency VARCHAR(3) NOT NULL DEFAULT 'ARS',
            label VARCHAR(20),
            note VARCHAR NOT NULL DEFAULT '',
            created_at TIMESTAMP WITHOUT TIME ZONE,
            updated_at TIMESTAMP WITHOUT TIME ZONE
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_savings_assignments_id "
        "ON budget_savings_assignments (id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_budget_savings_assignments_user_date "
        "ON budget_savings_assignments (user_id, date)"
    )


def _currency_for(connection, user_id: int) -> str:
    row = connection.execute(
        sa.text(
            "SELECT currency FROM budget_groups WHERE user_id = :user_id "
            "ORDER BY id LIMIT 1"
        ),
        {"user_id": user_id},
    ).fetchone()
    if row and row[0]:
        return str(row[0])
    row = connection.execute(
        sa.text("SELECT currency FROM budgets WHERE user_id = :user_id ORDER BY id LIMIT 1"),
        {"user_id": user_id},
    ).fetchone()
    if row and row[0]:
        return str(row[0])
    return "ARS"


def _seed_snapshots() -> None:
    connection = op.get_bind()
    month = date.today().strftime("%Y-%m")

    user_ids = [
        int(row[0]) for row in connection.execute(sa.text("SELECT id FROM users")).fetchall()
    ]
    for user_id in user_ids:
        currency = _currency_for(connection, user_id)
        connection.execute(
            sa.text(
                "INSERT INTO budget_plans "
                "(user_id, month, currency, created_at, updated_at) "
                "VALUES (:user_id, :month, :currency, now(), now()) "
                "ON CONFLICT (user_id, month) DO NOTHING"
            ),
            {"user_id": user_id, "month": month, "currency": currency},
        )
        plan_id = connection.execute(
            sa.text(
                "SELECT id FROM budget_plans WHERE user_id = :user_id AND month = :month"
            ),
            {"user_id": user_id, "month": month},
        ).scalar_one()

        legacy_groups = {
            row.name: row
            for row in connection.execute(
                sa.text(
                    "SELECT name, display_name, amount, is_active "
                    "FROM budget_groups WHERE user_id = :user_id"
                ),
                {"user_id": user_id},
            ).fetchall()
        }
        for name in GROUP_NAMES:
            legacy = legacy_groups.get(name)
            if legacy is not None:
                display_name = legacy.display_name or DISPLAY_NAMES[name]
                amount = float(legacy.amount or 0)
                is_active = bool(legacy.is_active)
            else:
                display_name = DISPLAY_NAMES[name]
                amount = 0.0
                is_active = True
            connection.execute(
                sa.text(
                    "INSERT INTO budget_plan_groups "
                    "(plan_id, name, display_name, amount, is_active) "
                    "VALUES (:plan_id, :name, :display_name, :amount, :is_active) "
                    "ON CONFLICT (plan_id, name) DO NOTHING"
                ),
                {
                    "plan_id": plan_id,
                    "name": name,
                    "display_name": display_name,
                    "amount": amount,
                    "is_active": is_active,
                },
            )

        legacy_budgets = {}
        for row in connection.execute(
            sa.text(
                "SELECT category_id, amount, alert_threshold, alert_thresholds, rollover "
                "FROM budgets WHERE user_id = :user_id AND is_active = true"
            ),
            {"user_id": user_id},
        ).fetchall():
            legacy_budgets[int(row.category_id)] = row

        categories = connection.execute(
            sa.text(
                "SELECT id, budget_group FROM categories WHERE user_id = :user_id ORDER BY id"
            ),
            {"user_id": user_id},
        ).fetchall()
        for cat_id, raw_group in categories:
            budget = legacy_budgets.get(int(cat_id))
            group_name = _map_category_group(raw_group)
            if budget is not None:
                budget_amount = float(budget.amount) if budget.amount is not None else None
                if budget_amount is not None and budget_amount <= 0:
                    budget_amount = None
                alert_threshold = (
                    float(budget.alert_threshold)
                    if budget.alert_threshold is not None
                    else 0.80
                )
                alert_thresholds = budget.alert_thresholds
                rollover = bool(budget.rollover)
            else:
                budget_amount = None
                alert_threshold = 0.80
                alert_thresholds = None
                rollover = False
            connection.execute(
                sa.text(
                    "INSERT INTO budget_plan_categories "
                    "(plan_id, category_id, group_name, amount, alert_threshold, "
                    "alert_thresholds, rollover, is_active) "
                    "VALUES (:plan_id, :category_id, :group_name, :amount, "
                    ":alert_threshold, :alert_thresholds, :rollover, true) "
                    "ON CONFLICT (plan_id, category_id) DO NOTHING"
                ),
                {
                    "plan_id": plan_id,
                    "category_id": int(cat_id),
                    "group_name": group_name,
                    "amount": budget_amount,
                    "alert_threshold": alert_threshold,
                    "alert_thresholds": alert_thresholds,
                    "rollover": rollover,
                },
            )


def upgrade() -> None:
    _create_tables()
    _seed_snapshots()


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS budget_savings_assignments")
    op.execute("DROP TABLE IF EXISTS budget_plan_categories")
    op.execute("DROP TABLE IF EXISTS budget_plan_groups")
    op.execute("DROP TABLE IF EXISTS budget_plans")
