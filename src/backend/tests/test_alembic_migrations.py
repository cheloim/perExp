"""Caso de uso de Alembic de punta a punta.

Crea una base vacía, aplica `alembic upgrade head`, verifica que el esquema
esperado exista y que `alembic check` no detecte diferencias contra los modelos.

Corre en un subprocess para que `env.py` no contamine el `DATABASE_URL` ni los
engines importados por el resto de la suite.
"""

import base64
import hashlib
import os
import subprocess
import sys
import uuid
from pathlib import Path

import psycopg
from alembic.config import Config
from alembic.script import ScriptDirectory
from cryptography.fernet import Fernet

BACKEND_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
TEST_SECRET = "test-secret-key-that-is-at-least-32-chars-long"


def admin_url() -> str:
    return os.environ.get(
        "TEST_DATABASE_URL",
        "postgresql://expenses_user:pPwsrqtfBm1exxVE32GiTu8HdT2H34@localhost:5432/expenses_test",
    )


def run_alembic(*args: str, database_url: str) -> subprocess.CompletedProcess:
    env = {**os.environ, "DATABASE_URL": database_url, "SECRET_KEY": TEST_SECRET}
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=BACKEND_DIR,
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )
    assert result.returncode == 0, (
        f"alembic {' '.join(args)} falló:\n{result.stdout}\n{result.stderr}"
    )
    return result


def test_upgrade_head_creates_the_schema_and_matches_the_models():
    url = admin_url()
    database = f"alembic_test_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(f'CREATE DATABASE "{database}"')

    database_url = url.rsplit("/", 1)[0] + "/" + database
    try:
        run_alembic("upgrade", "head", database_url=database_url)

        head = ScriptDirectory.from_config(Config(str(ALEMBIC_INI))).get_current_head()
        with psycopg.connect(database_url) as conn:
            version = conn.execute("SELECT version_num FROM alembic_version").fetchone()[0]
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
                )
            }
            expense_columns = {
                row[0]
                for row in conn.execute(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_name = 'expenses'"
                )
            }
            review_columns = {
                row[0]
                for row in conn.execute(
                    "SELECT column_name FROM information_schema.columns "
                    "WHERE table_name = 'categorization_reviews'"
                )
            }

        assert version == head
        assert {
            "users",
            "expenses",
            "categorization_reviews",
            "alembic_version",
            "budget_plans",
            "budget_plan_groups",
            "budget_plan_categories",
            "budget_savings_assignments",
        } <= tables
        assert "is_recurring_projection" in expense_columns
        assert "bulk_applied" in review_columns

        # El contrato: una base creada por Alembic no difiere de los modelos.
        run_alembic("check", database_url=database_url)
    finally:
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s",
                (database,),
            )
            conn.execute(f'DROP DATABASE IF EXISTS "{database}"')


def test_encrypt_plaintext_settings_migration_is_idempotent():
    url = admin_url()
    database = f"alembic_settings_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(f'CREATE DATABASE "{database}"')

    database_url = url.rsplit("/", 1)[0] + "/" + database
    try:
        run_alembic("upgrade", "000000000010", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            conn.execute(
                "INSERT INTO settings (key, value) VALUES (%s, %s), (%s, %s), (%s, %s)",
                (
                    "7:ppi_api_key",
                    "legacy-key",
                    "7:ppi_api_secret",
                    "legacy-secret",
                    "7:iol_username",
                    "legacy-user",
                ),
            )
            conn.commit()

        run_alembic("upgrade", "head", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            encrypted = dict(conn.execute("SELECT key, value FROM settings").fetchall())

        fernet = Fernet(base64.urlsafe_b64encode(hashlib.sha256(TEST_SECRET.encode()).digest()))
        assert fernet.decrypt(encrypted["7:ppi_api_key"].encode()).decode() == "legacy-key"
        assert fernet.decrypt(encrypted["7:ppi_api_secret"].encode()).decode() == "legacy-secret"
        assert fernet.decrypt(encrypted["7:iol_username"].encode()).decode() == "legacy-user"

        # Downgrade es a propósito un no-op; volver a subir no debe cifrar dos veces.
        run_alembic("downgrade", "000000000010", database_url=database_url)
        run_alembic("upgrade", "head", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            again = dict(conn.execute("SELECT key, value FROM settings").fetchall())
        assert again == encrypted
    finally:
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s",
                (database,),
            )
            conn.execute(f'DROP DATABASE IF EXISTS "{database}"')


def test_budget_monthly_plan_migration_seeds_and_downgrades_idempotently():
    from datetime import date

    url = admin_url()
    database = f"alembic_budgets_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(url, autocommit=True) as conn:
        conn.execute(f'CREATE DATABASE "{database}"')

    database_url = url.rsplit("/", 1)[0] + "/" + database
    month = date.today().strftime("%Y-%m")
    try:
        run_alembic("upgrade", "000000000011", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            conn.execute(
                "DROP TABLE IF EXISTS budget_savings_assignments, "
                "budget_plan_categories, budget_plan_groups, budget_plans"
            )
            user_id = conn.execute(
                "INSERT INTO users (email, full_name, hashed_password, email_verified, is_active) "
                "VALUES (%s, %s, %s, true, true) RETURNING id",
                ("legacy@example.test", "Legacy User", "hash"),
            ).fetchone()[0]
            cat_ahorro = conn.execute(
                "INSERT INTO categories (name, user_id, budget_group) "
                "VALUES (%s, %s, %s) RETURNING id",
                ("Inversiones", user_id, "ahorro"),
            ).fetchone()[0]
            cat_gustos = conn.execute(
                "INSERT INTO categories (name, user_id, budget_group) "
                "VALUES (%s, %s, %s) RETURNING id",
                ("Restaurantes", user_id, "gustos"),
            ).fetchone()[0]
            cat_sin = conn.execute(
                "INSERT INTO categories (name, user_id, budget_group) "
                "VALUES (%s, %s, %s) RETURNING id",
                ("Servicios", user_id, "necesidades"),
            ).fetchone()[0]
            conn.execute(
                "INSERT INTO budget_groups "
                "(user_id, name, display_name, percentage, amount, currency, is_active) "
                "VALUES (%s, %s, %s, %s, %s, %s, true), "
                "(%s, %s, %s, %s, %s, %s, true)",
                (
                    user_id,
                    "necesidades",
                    "Necesidades",
                    50,
                    100000,
                    "USD",
                    user_id,
                    "gustos",
                    "Gustos",
                    30,
                    50000,
                    "USD",
                ),
            )
            conn.execute(
                "INSERT INTO budgets "
                "(user_id, category_id, amount, currency, alert_threshold, "
                "alert_thresholds, rollover, is_active) "
                "VALUES (%s, %s, %s, %s, %s, %s, true, true)",
                (user_id, cat_ahorro, 30000, "USD", 0.9, "[0.7, 0.95]"),
            )

        run_alembic("upgrade", "head", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            plan = conn.execute(
                "SELECT id, currency FROM budget_plans WHERE user_id = %s AND month = %s",
                (user_id, month),
            ).fetchone()
            assert plan is not None
            plan_id, currency = plan
            assert currency == "USD"
            groups = {
                row[0]: (row[1], row[2])
                for row in conn.execute(
                    "SELECT name, display_name, amount FROM budget_plan_groups WHERE plan_id = %s",
                    (plan_id,),
                ).fetchall()
            }
            assert groups["necesidades"] == ("Necesidades", 100000.0)
            assert groups["gustos"] == ("Gustos", 50000.0)
            assert groups["ahorro"] == ("Ahorro", 0.0)
            categories = {
                row[0]: row[1:]
                for row in conn.execute(
                    "SELECT category_id, group_name, amount, alert_threshold, "
                    "alert_thresholds, rollover FROM budget_plan_categories "
                    "WHERE plan_id = %s",
                    (plan_id,),
                ).fetchall()
            }
            assert categories[cat_ahorro][:3] == ("gustos", 30000.0, 0.9)
            assert categories[cat_ahorro][3] == "[0.7, 0.95]"
            assert categories[cat_ahorro][4] is True
            assert categories[cat_gustos][:2] == ("gustos", None)
            assert categories[cat_sin][:2] == ("necesidades", None)
            legacy_counts = (
                conn.execute("SELECT count(*) FROM budgets").fetchone()[0],
                conn.execute("SELECT count(*) FROM budget_groups").fetchone()[0],
            )
            assert legacy_counts == (1, 2)
            conn.execute(
                "UPDATE budget_plan_groups SET amount = 777 "
                "WHERE plan_id = %s AND name = 'necesidades'",
                (plan_id,),
            )

        # Rerunning the revision does not duplicate rows nor overwrite edits.
        run_alembic("stamp", "000000000011", database_url=database_url)
        run_alembic("upgrade", "head", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            assert conn.execute("SELECT count(*) FROM budget_plans").fetchone()[0] == 1
            assert conn.execute("SELECT count(*) FROM budget_plan_groups").fetchone()[0] == 3
            assert conn.execute("SELECT count(*) FROM budget_plan_categories").fetchone()[0] == 3
            edited = conn.execute(
                "SELECT amount FROM budget_plan_groups WHERE plan_id = %s AND name = 'necesidades'",
                (plan_id,),
            ).fetchone()[0]
            assert edited == 777.0

        run_alembic("downgrade", "000000000011", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            tables = {
                row[0]
                for row in conn.execute(
                    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
                )
            }
            assert (
                not {
                    "budget_plans",
                    "budget_plan_groups",
                    "budget_plan_categories",
                    "budget_savings_assignments",
                }
                & tables
            )
            assert conn.execute("SELECT count(*) FROM budgets").fetchone()[0] == 1
            assert conn.execute("SELECT count(*) FROM budget_groups").fetchone()[0] == 2

        run_alembic("upgrade", "head", database_url=database_url)
        with psycopg.connect(database_url) as conn:
            seeded = conn.execute(
                "SELECT g.amount FROM budget_plan_groups g "
                "JOIN budget_plans p ON p.id = g.plan_id "
                "WHERE p.user_id = %s AND g.name = 'necesidades'",
                (user_id,),
            ).fetchone()[0]
            assert seeded == 100000.0
    finally:
        with psycopg.connect(url, autocommit=True) as conn:
            conn.execute(
                "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = %s",
                (database,),
            )
            conn.execute(f'DROP DATABASE IF EXISTS "{database}"')
