"""contractual loan snapshots and backfill

Stores the contract schedule at the loan load date so the projection can draw
the original plan next to what actually happened. Existing loans are
reconstructed from their paid rows and registered advances; when that data is
not consistent, the snapshot starts at the migration date with a warning.

Revision ID: 000000000009
Revises: 000000000008
Create Date: 2026-12-10
"""

from __future__ import annotations

import calendar
import json
import logging
from collections.abc import Sequence
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, localcontext

from sqlalchemy import text

from alembic import op

revision: str = "000000000009"
down_revision: str | Sequence[str] | None = "000000000008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TWO_PLACES = Decimal("0.01")
FALLBACK_WARNING = (
    "No pudimos reconstruir el cronograma desde la fecha de carga; la línea "
    "contractual arranca en la fecha de migración."
)

logger = logging.getLogger("alembic.runtime.migration")


def _dec(value: Decimal | int | float | str) -> Decimal:
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _money(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _monthly_rate(tna: Decimal | int | float | str) -> Decimal:
    return _dec(tna) / Decimal(100) / Decimal(12)


def _french_payment(principal: Decimal, tna: Decimal, installments: int) -> Decimal:
    balance = _dec(principal)
    if installments <= 0 or balance <= 0:
        return _money(0)
    rate = _monthly_rate(tna)
    if rate == 0:
        return _money(balance / Decimal(installments))
    with localcontext() as ctx:
        ctx.prec = 28
        factor = Decimal(1) - (Decimal(1) + rate) ** (-installments)
        return _money(balance * rate / factor)


def _amortization_rows(
    principal: Decimal, tna: Decimal, installments: int
) -> list[dict[str, Decimal]]:
    # Frozen copy for this migration: do not import live service code here.
    balance = _money(principal)
    if installments <= 0:
        return []
    rate = _monthly_rate(tna)
    payment = _french_payment(balance, tna, installments)
    rows: list[dict[str, Decimal]] = []
    for number in range(1, installments + 1):
        interest = _money(balance * rate)
        if number == installments:
            capital = balance
        else:
            capital = _money(payment - interest)
            if capital <= 0:
                capital = _money(balance / Decimal(installments - number + 1))
        capital = min(capital, balance)
        amount = _money(capital + interest)
        balance = _money(balance - capital)
        if balance < 0:
            balance = _money(0)
        rows.append(
            {
                "amount": amount,
                "capital": capital,
                "interest": interest,
                "balance": balance,
            }
        )
    return rows


def _add_months(value: date, months: int) -> date:
    month_index = value.month - 1 + months
    year = value.year + month_index // 12
    month = month_index % 12 + 1
    day = min(value.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _serialize_rows(rows: list[dict]) -> list[dict]:
    serialized = []
    for item in sorted(rows, key=lambda row: row["number"]):
        serialized.append(
            {
                "number": int(item["number"]),
                "due_date": item["due_date"].isoformat(),
                "amount": str(_money(item["amount"])),
                "capital": str(_money(item["capital"])),
                "interest": str(_money(item["interest"])),
                "balance": str(_money(item["balance"])),
            }
        )
    return serialized


def _build_payload(
    *,
    as_of: date,
    balance: Decimal,
    tna: Decimal,
    term_total: int,
    paid_installments: int,
    next_due_date: date,
    unit: str,
    rows: list[dict],
) -> dict:
    return {
        "as_of": as_of.isoformat(),
        "balance": str(_money(balance)),
        "tna": str(tna),
        "term_total": int(term_total),
        "paid_installments": int(paid_installments),
        "next_due_date": next_due_date.isoformat(),
        "unit": unit,
        "installments": _serialize_rows(rows),
    }


def _snapshot_for(
    loan: dict,
    installments: list[dict],
    prepayments: list[dict],
) -> tuple[dict, str | None, str, str]:
    paid_rows = [item for item in installments if item["status"] == "paid"]
    pending = [item for item in installments if item["status"] == "pending"]
    canceled = [item for item in installments if item["status"] == "canceled"]

    load_paid = int(loan["paid_installments"]) - len(paid_rows)
    term_total = int(loan["term_total"])
    reason: str | None = None
    if load_paid < 0:
        reason = "hay más cuotas pagas registradas que las informadas al cargar"
    elif load_paid >= term_total:
        reason = "las cuotas pagas no dejan cuotas pendientes"
    elif len(paid_rows) + len(pending) + len(canceled) != term_total - load_paid:
        reason = "la cantidad de cuotas no coincide con el plazo informado"
    elif any(int(item["number"]) <= load_paid for item in paid_rows):
        reason = "hay cuotas pagas antes de la fecha de carga"

    load_balance = _money(
        _dec(loan["current_balance"])
        + sum((_dec(item["capital"]) for item in paid_rows), Decimal(0))
        + sum((_dec(item["amount"]) for item in prepayments), Decimal(0))
    )
    if reason is None and load_balance <= 0:
        reason = "el saldo reconstruido no es positivo"
    if (
        reason is None
        and load_paid == 0
        and loan["principal"] is not None
        and abs(load_balance - _dec(loan["principal"])) > Decimal("1.00")
    ):
        reason = "el saldo reconstruido no coincide con el monto original"

    created_at = loan["created_at"]
    if isinstance(created_at, datetime):
        loaded_on = created_at.date()
    elif isinstance(created_at, date):
        loaded_on = created_at
    else:
        loaded_on = date.today()

    if reason is None:
        load_remaining = term_total - load_paid
        load_next_due = _add_months(loan["start_date"], load_paid + 1)
        rows = _amortization_rows(load_balance, _dec(loan["tna"]), load_remaining)
        reconstructed = []
        for offset, row in enumerate(rows):
            reconstructed.append(
                {
                    "number": load_paid + 1 + offset,
                    "due_date": _add_months(load_next_due, offset),
                    "amount": row["amount"],
                    "capital": row["capital"],
                    "interest": row["interest"],
                    "balance": row["balance"],
                }
            )
        payload = _build_payload(
            as_of=loaded_on,
            balance=load_balance,
            tna=_dec(loan["tna"]),
            term_total=term_total,
            paid_installments=load_paid,
            next_due_date=load_next_due,
            unit=loan["unit"],
            rows=reconstructed,
        )
        return payload, None, "reconstruction", "reconstructed"

    fallback_rows = [
        {
            "number": int(item["number"]),
            "due_date": item["due_date"],
            "amount": _dec(item["amount"]),
            "capital": _dec(item["capital"]),
            "interest": _dec(item["interest"]),
            "balance": _dec(item["balance"]),
        }
        for item in pending
    ]
    payload = _build_payload(
        as_of=date.today(),
        balance=_dec(loan["current_balance"]),
        tna=_dec(loan["tna"]),
        term_total=term_total,
        paid_installments=int(loan["paid_installments"]),
        next_due_date=loan["next_due_date"],
        unit=loan["unit"],
        rows=fallback_rows,
    )
    warning = f"{FALLBACK_WARNING[:-1]} ({reason})." if reason else FALLBACK_WARNING
    return payload, warning, "migration", "fallback"


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE IF NOT EXISTS loan_schedule_snapshots (
            id SERIAL PRIMARY KEY,
            loan_id INTEGER NOT NULL REFERENCES loans (id) ON DELETE CASCADE,
            kind VARCHAR(20) NOT NULL DEFAULT 'contractual',
            source VARCHAR(20) NOT NULL,
            confidence VARCHAR(20) NOT NULL,
            as_of DATE NOT NULL,
            payload JSON NOT NULL,
            warning TEXT,
            created_at TIMESTAMP WITHOUT TIME ZONE NOT NULL DEFAULT now(),
            CONSTRAINT uq_loan_schedule_snapshots_loan_kind UNIQUE (loan_id, kind)
        )
        """
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_schedule_snapshots_id ON loan_schedule_snapshots (id)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_loan_schedule_snapshots_loan_id "
        "ON loan_schedule_snapshots (loan_id)"
    )

    conn = op.get_bind()
    loans = (
        conn.execute(
            text(
                """
                SELECT id, principal, current_balance, tna, term_total,
                       paid_installments, start_date, next_due_date, status,
                       unit, created_at
                FROM loans
                ORDER BY id
                """
            )
        )
        .mappings()
        .all()
    )
    for loan in loans:
        exists = conn.execute(
            text(
                "SELECT 1 FROM loan_schedule_snapshots "
                "WHERE loan_id = :loan_id AND kind = 'contractual'"
            ),
            {"loan_id": loan["id"]},
        ).scalar()
        if exists:
            continue
        installments = (
            conn.execute(
                text(
                    """
                    SELECT number, due_date, amount, capital, interest, balance, status
                    FROM loan_installments
                    WHERE loan_id = :loan_id
                    ORDER BY number
                    """
                ),
                {"loan_id": loan["id"]},
            )
            .mappings()
            .all()
        )
        prepayments = (
            conn.execute(
                text(
                    "SELECT date, amount FROM loan_prepayments "
                    "WHERE loan_id = :loan_id ORDER BY date, id"
                ),
                {"loan_id": loan["id"]},
            )
            .mappings()
            .all()
        )
        payload, warning, source, confidence = _snapshot_for(
            dict(loan), [dict(row) for row in installments], [dict(row) for row in prepayments]
        )
        if confidence == "fallback":
            logger.warning("loan %s: snapshot fallback (%s)", loan["id"], warning)
        conn.execute(
            text(
                """
                INSERT INTO loan_schedule_snapshots
                    (loan_id, kind, source, confidence, as_of, payload, warning, created_at)
                VALUES
                    (:loan_id, 'contractual', :source, :confidence, :as_of,
                     CAST(:payload AS JSON), :warning, now())
                """
            ),
            {
                "loan_id": loan["id"],
                "source": source,
                "confidence": confidence,
                "as_of": date.fromisoformat(payload["as_of"]),
                "payload": json.dumps(payload),
                "warning": warning,
            },
        )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS loan_schedule_snapshots")
