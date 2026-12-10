"""Contractual snapshots for loans.

The chart compares the contract signed at load time with what actually
happened. A loan loaded through the app gets an exact snapshot immediately;
loans that existed before this feature are reconstructed from the load date.
When the stored rows cannot be reconciled, the snapshot starts at the
migration date with ``confidence = fallback`` instead of inventing history.
"""

from __future__ import annotations

from datetime import date
from decimal import ROUND_HALF_UP, Decimal, localcontext

from sqlalchemy.orm import Session

from app.models import Loan, LoanInstallment, LoanScheduleSnapshot
from app.services.date_utils import add_months

TWO_PLACES = Decimal("0.01")
KIND_CONTRACTUAL = "contractual"
SOURCE_CREATION = "creation"
SOURCE_RECONSTRUCTION = "reconstruction"
SOURCE_MIGRATION = "migration"
CONFIDENCE_EXACT = "exact"
CONFIDENCE_RECONSTRUCTED = "reconstructed"
CONFIDENCE_FALLBACK = "fallback"
FALLBACK_WARNING = (
    "No pudimos reconstruir el cronograma desde la fecha de carga; la línea "
    "contractual arranca en la fecha de migración."
)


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
    """Self-contained copy of the French schedule used by the migration.

    Snapshot reconstruction must not depend on mutable service code, so this
    module keeps the same algorithm the main loans service uses.
    """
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


def _row_payload(item: LoanInstallment) -> dict:
    return {
        "number": item.number,
        "due_date": item.due_date.isoformat(),
        "amount": str(_money(item.amount)),
        "capital": str(_money(item.capital)),
        "interest": str(_money(item.interest)),
        "balance": str(_money(item.balance)),
    }


def build_payload(
    *,
    as_of: date,
    balance: Decimal,
    tna: Decimal,
    term_total: int,
    paid_installments: int,
    next_due_date: date,
    unit: str,
    rows: list[LoanInstallment] | list[dict],
) -> dict:
    """Serialize a contractual schedule with string decimals for JSON safety."""
    serialized = []
    for item in sorted(
        rows, key=lambda row: row["number"] if isinstance(row, dict) else row.number
    ):
        if isinstance(item, dict):
            serialized.append(
                {
                    "number": int(item["number"]),
                    "due_date": item["due_date"].isoformat()
                    if isinstance(item["due_date"], date)
                    else str(item["due_date"]),
                    "amount": str(_money(item["amount"])),
                    "capital": str(_money(item["capital"])),
                    "interest": str(_money(item["interest"])),
                    "balance": str(_money(item["balance"])),
                }
            )
        else:
            serialized.append(_row_payload(item))
    return {
        "as_of": as_of.isoformat(),
        "balance": str(_money(balance)),
        "tna": str(tna),
        "term_total": int(term_total),
        "paid_installments": int(paid_installments),
        "next_due_date": next_due_date.isoformat(),
        "unit": unit,
        "installments": serialized,
    }


def get_snapshot(loan: Loan, db: Session | None = None) -> LoanScheduleSnapshot | None:
    """Prefer the loaded relationship; fall back to one query when needed."""
    for snapshot in loan.schedule_snapshots:
        if snapshot.kind == KIND_CONTRACTUAL:
            return snapshot
    if db is None:
        return None
    return (
        db.query(LoanScheduleSnapshot)
        .filter(
            LoanScheduleSnapshot.loan_id == loan.id,
            LoanScheduleSnapshot.kind == KIND_CONTRACTUAL,
        )
        .first()
    )


def snapshot_term_total(snapshot: LoanScheduleSnapshot | None, fallback: int) -> int:
    if snapshot is None:
        return fallback
    try:
        return int(snapshot.payload.get("term_total", fallback))
    except (TypeError, ValueError):
        return fallback


def contract_term_total(loan: Loan, db: Session | None = None) -> int:
    """Original contractual term, unaffected by later reduce-term advances."""
    return snapshot_term_total(get_snapshot(loan, db), loan.term_total)


def create_snapshot(
    db: Session,
    loan: Loan,
    *,
    as_of: date,
    rows: list[LoanInstallment] | list[dict],
    source: str,
    confidence: str,
    warning: str | None = None,
    balance: Decimal | None = None,
    term_total: int | None = None,
    paid_installments: int | None = None,
    next_due_date: date | None = None,
) -> LoanScheduleSnapshot:
    existing = get_snapshot(loan, db)
    if existing is not None:
        return existing
    payload = build_payload(
        as_of=as_of,
        balance=_dec(loan.current_balance) if balance is None else balance,
        tna=_dec(loan.tna),
        term_total=loan.term_total if term_total is None else term_total,
        paid_installments=(
            loan.paid_installments if paid_installments is None else paid_installments
        ),
        next_due_date=loan.next_due_date if next_due_date is None else next_due_date,
        unit=loan.unit,
        rows=rows,
    )
    snapshot = LoanScheduleSnapshot(
        loan=loan,
        kind=KIND_CONTRACTUAL,
        source=source,
        confidence=confidence,
        as_of=as_of,
        payload=payload,
        warning=warning,
    )
    db.add(snapshot)
    db.flush()
    return snapshot


def _reconstruct_payload(db: Session, loan: Loan) -> tuple[dict | None, str | None]:
    installments = sorted(loan.installments, key=lambda item: item.number)
    paid_rows = [item for item in installments if item.status == "paid"]
    pending = [item for item in installments if item.status == "pending"]
    canceled = [item for item in installments if item.status == "canceled"]

    load_paid = loan.paid_installments - len(paid_rows)
    if load_paid < 0:
        return None, "hay más cuotas pagas registradas que las informadas al cargar"
    if load_paid >= loan.term_total:
        return None, "las cuotas pagas no dejan cuotas pendientes"
    load_remaining = loan.term_total - load_paid
    if len(paid_rows) + len(pending) + len(canceled) != load_remaining:
        return None, "la cantidad de cuotas no coincide con el plazo informado"
    if any(item.number <= load_paid for item in paid_rows):
        return None, "hay cuotas pagas antes de la fecha de carga"

    prepayments = list(loan.prepayments)
    load_balance = _money(
        _dec(loan.current_balance)
        + sum((_dec(item.capital) for item in paid_rows), Decimal(0))
        + sum((_dec(item.amount) for item in prepayments), Decimal(0))
    )
    if load_balance <= 0:
        return None, "el saldo reconstruido no es positivo"
    if (
        load_paid == 0
        and loan.principal is not None
        and abs(load_balance - _dec(loan.principal)) > Decimal("1.00")
    ):
        return None, "el saldo reconstruido no coincide con el monto original"

    load_next_due = add_months(loan.start_date, load_paid + 1)
    rows = _amortization_rows(load_balance, _dec(loan.tna), load_remaining)
    reconstructed: list[dict] = []
    for offset, row in enumerate(rows):
        number = load_paid + 1 + offset
        reconstructed.append(
            {
                "number": number,
                "due_date": add_months(load_next_due, offset),
                "amount": row["amount"],
                "capital": row["capital"],
                "interest": row["interest"],
                "balance": row["balance"],
            }
        )

    as_of = loan.created_at.date() if loan.created_at is not None else date.today()
    payload = build_payload(
        as_of=as_of,
        balance=load_balance,
        tna=_dec(loan.tna),
        term_total=loan.term_total,
        paid_installments=load_paid,
        next_due_date=load_next_due,
        unit=loan.unit,
        rows=reconstructed,
    )
    return payload, None


def ensure_snapshot(db: Session, loan: Loan) -> LoanScheduleSnapshot:
    """Return the contractual snapshot, creating it lazily if it is missing."""
    existing = get_snapshot(loan, db)
    if existing is not None:
        return existing

    payload, reason = _reconstruct_payload(db, loan)
    if payload is not None:
        return create_snapshot(
            db,
            loan,
            as_of=payload_as_of(payload),
            rows=payload_rows(payload),
            source=SOURCE_RECONSTRUCTION,
            confidence=CONFIDENCE_RECONSTRUCTED,
            balance=_dec(payload["balance"]),
            term_total=int(payload["term_total"]),
            paid_installments=int(payload["paid_installments"]),
            next_due_date=payload_next_due(payload),
        )

    pending = sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    warning = FALLBACK_WARNING
    if reason:
        warning = f"{FALLBACK_WARNING[:-1]} ({reason})."
    return create_snapshot(
        db,
        loan,
        as_of=date.today(),
        rows=pending,
        source=SOURCE_MIGRATION,
        confidence=CONFIDENCE_FALLBACK,
        warning=warning,
        balance=_dec(loan.current_balance),
        term_total=loan.term_total,
        paid_installments=loan.paid_installments,
        next_due_date=loan.next_due_date,
    )


def payload_as_of(payload: dict) -> date:
    return date.fromisoformat(str(payload["as_of"]))


def payload_next_due(payload: dict) -> date:
    return date.fromisoformat(str(payload["next_due_date"]))


def payload_rows(payload: dict) -> list[dict]:
    rows = []
    for item in payload.get("installments") or []:
        rows.append(
            {
                "number": int(item["number"]),
                "due_date": date.fromisoformat(str(item["due_date"])),
                "amount": _dec(item["amount"]),
                "capital": _dec(item["capital"]),
                "interest": _dec(item["interest"]),
                "balance": _dec(item["balance"]),
            }
        )
    return rows
