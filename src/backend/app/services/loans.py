"""Loans domain service: French amortization, UVA and prepayment rules.

The router only binds HTTP to these functions. All amounts are handled as
``Decimal`` and persisted with ``Numeric``; floats only appear in the response
contract.
"""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from decimal import Decimal

import requests
from fastapi import HTTPException
from sqlalchemy.orm import Session, selectinload

from app.database import SessionLocal
from app.models import (
    Loan,
    LoanInstallment,
    LoanPrepayment,
    User,
    UvaRate,
)
from app.schemas.loans import (
    LoanCancelRequest,
    LoanCreate,
    LoanPayRequest,
    LoanPrepaymentCreate,
    LoanUpdate,
    validate_tna_tea,
)
from app.services import loan_schedules
from app.services.access import scoped_user_ids_for
from app.services.date_utils import add_months
from app.services.encryption import compute_hmac
from app.services.loan_math import (
    TWO_PLACES,
    _dec,
    _float,
    _money,
    _rate,
    _uva_value,
    amortization_rows,
    french_payment,
    monthly_rate,
)

logger = logging.getLogger(__name__)

# BCRA variable 31 = UVA (serie 7913), served by the v4 monetary series API.
BCRA_UVA_URL = "https://api.bcra.gob.ar/estadisticas/v4.0/monetarias/31?limit=1"
UVA_FETCH_TIMEOUT = 10


def fee_exemption_threshold(start_date: date, term_total: int) -> date:
    """The greater of 25% of the term (rounded up) and 180 days from start."""
    term_months = math.ceil(term_total * 0.25)
    by_term = add_months(start_date, term_months)
    by_days = start_date + timedelta(days=180)
    return max(by_term, by_days)


def is_fee_exempt(start_date: date, term_total: int, prepayment_date: date) -> bool:
    return prepayment_date >= fee_exemption_threshold(start_date, term_total)


def _entity_hmac(entity: str) -> str:
    return compute_hmac(entity.strip().lower())


def _user_name(db: Session, user_id: int) -> str | None:
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return None
    return user.full_name or user.email


def _visible_loan(db: Session, user: User, loan_id: int) -> Loan:
    user_ids = scoped_user_ids_for(user.id, db)
    loan = (
        db.query(Loan)
        .options(
            selectinload(Loan.installments),
            selectinload(Loan.schedule_snapshots),
        )
        .filter(Loan.id == loan_id, Loan.user_id.in_(user_ids))
        .first()
    )
    if loan is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado")
    return loan


def _owned_loan(db: Session, user: User, loan_id: int) -> Loan:
    loan = (
        db.query(Loan)
        .options(
            selectinload(Loan.installments),
            selectinload(Loan.schedule_snapshots),
        )
        .filter(Loan.id == loan_id, Loan.user_id == user.id)
        .first()
    )
    if loan is None:
        raise HTTPException(status_code=404, detail="Crédito no encontrado")
    return loan


def _pending(loan: Loan) -> list[LoanInstallment]:
    return sorted(
        (item for item in loan.installments if item.status == "pending"),
        key=lambda item: item.number,
    )


def _installment_response(item: LoanInstallment, unit: str, uva: UvaRate | None) -> dict:
    amount_ars: Decimal | None
    if unit == "UVA":
        amount_ars = _money(item.amount * uva.value) if uva else None
    else:
        amount_ars = _money(item.amount)
    return {
        "id": item.id,
        "number": item.number,
        "due_date": item.due_date,
        "amount": float(item.amount),
        "amount_ars": _float(amount_ars),
        "capital": float(item.capital),
        "interest": float(item.interest),
        "balance": float(item.balance),
        "status": item.status,
        "paid_at": item.paid_at,
        "paid_amount": _float(item.paid_amount),
        "paid_amount_ars": _float(item.paid_amount_ars),
    }


def loan_to_response(
    db: Session,
    loan: Loan,
    *,
    uva: UvaRate | None = None,
    user_name: str | None = None,
) -> dict:
    installments = list(loan.installments)
    pending = [item for item in installments if item.status == "pending"]
    next_installment = (
        min(pending, key=lambda item: (item.due_date, item.number)) if pending else None
    )
    payment = next_installment.amount if next_installment else Decimal(0)
    if user_name is None:
        user_name = _user_name(db, loan.user_id)
    snapshot = loan_schedules.get_snapshot(loan, db)
    contract_term_total = loan_schedules.snapshot_term_total(snapshot, loan.term_total)

    if loan.unit == "UVA" and uva is not None:
        balance_ars = _money(loan.current_balance * uva.value)
        payment_ars = _money(payment * uva.value)
        uva_value = _float(uva.value)
        uva_date = uva.date
    else:
        balance_ars = None
        payment_ars = None
        uva_value = None
        uva_date = None

    return {
        "id": loan.id,
        "user_id": loan.user_id,
        "user_name": user_name,
        "type": loan.type,
        "entity": loan.entity,
        "unit": loan.unit,
        "principal": _float(loan.principal),
        "current_balance": float(loan.current_balance),
        "current_balance_ars": _float(balance_ars),
        "payment": _float(payment),
        "payment_ars": _float(payment_ars),
        "tna": float(loan.tna),
        "tea": float(loan.tea),
        "term_total": loan.term_total,
        "contract_term_total": contract_term_total,
        "paid_installments": loan.paid_installments,
        "remaining_installments": len(pending),
        "start_date": loan.start_date,
        "next_due_date": loan.next_due_date,
        "status": loan.status,
        "fee_rate": float(loan.fee_rate),
        "notes": loan.notes,
        "uva_value": uva_value,
        "uva_date": uva_date,
        "created_at": loan.created_at,
        "updated_at": loan.updated_at,
    }


def prepayment_response(item: LoanPrepayment) -> dict:
    return {
        "id": item.id,
        "loan_id": item.loan_id,
        "date": item.date,
        "amount": float(item.amount),
        "amount_ars": _float(item.amount_ars),
        "fee": float(item.fee),
        "strategy": item.strategy,
        "impact": _prepayment_impact(item),
        "notes": item.notes,
        "created_at": item.created_at,
    }


def schedule_response(loan: Loan, uva: UvaRate | None) -> dict:
    return {
        "loan_id": loan.id,
        "unit": loan.unit,
        "uva_value": _float(uva.value) if uva else None,
        "uva_date": uva.date if uva else None,
        "installments": [
            _installment_response(item, loan.unit, uva)
            for item in sorted(loan.installments, key=lambda row: row.number)
        ],
    }


def _apply_rows(installments: list[LoanInstallment], rows: list[dict[str, Decimal]]) -> None:
    for item, row in zip(installments, rows, strict=True):
        item.amount = row["amount"]
        item.capital = row["capital"]
        item.interest = row["interest"]
        item.balance = row["balance"]


def _recalculate_pending(loan: Loan, new_balance: Decimal) -> None:
    pending = _pending(loan)
    if not pending or new_balance <= 0:
        return
    # Dates and the number of installments are preserved: rule B keeps the term.
    _apply_rows(pending, amortization_rows(new_balance, loan.tna, len(pending)))


def _recalculate_after_prepayment(
    pending: list[LoanInstallment],
    tna: Decimal,
    old_balance: Decimal,
    new_balance: Decimal,
    prepayment_date: date,
) -> None:
    """Recalculate rule B, prorating the first coupon by the advance date.

    The next coupon accrues interest on the old balance until the advance and
    on the reduced balance after it. A coupon that is already due is left
    untouched; the reduced balance then impacts the following coupons.
    """
    if not pending or new_balance <= 0:
        return

    first = pending[0]
    period_end = first.due_date
    period_start = add_months(period_end, -1)

    if prepayment_date >= period_end:
        first_balance = _money(new_balance - _dec(first.capital))
        if first_balance < 0:
            first.capital = new_balance
            first.amount = _money(_dec(first.capital) + _dec(first.interest))
            first.balance = _money(0)
            for item in pending[1:]:
                item.status = "canceled"
            return
        first.balance = _money(first_balance)
        remaining = pending[1:]
        if remaining and first_balance > 0:
            _apply_rows(remaining, amortization_rows(first_balance, tna, len(remaining)))
        else:
            for item in remaining:
                item.status = "canceled"
        return

    if prepayment_date <= period_start:
        _apply_rows(pending, amortization_rows(new_balance, tna, len(pending)))
        return

    period_days = (period_end - period_start).days
    if period_days <= 0:
        _apply_rows(pending, amortization_rows(new_balance, tna, len(pending)))
        return

    days_after = (period_end - prepayment_date).days
    days_before = period_days - days_after
    rate = monthly_rate(tna)
    interest = _money(
        rate
        * (_dec(old_balance) * days_before + _dec(new_balance) * days_after)
        / Decimal(period_days)
    )
    new_payment = french_payment(new_balance, tna, len(pending))
    amount = max(new_payment, interest)
    capital = _money(amount - interest)
    if capital > new_balance:
        capital = new_balance
        amount = _money(capital + interest)

    first.amount = _money(amount)
    first.capital = capital
    first.interest = interest
    first.balance = _money(new_balance - capital)

    remaining = pending[1:]
    if remaining and first.balance > 0:
        _apply_rows(remaining, amortization_rows(first.balance, tna, len(remaining)))
    else:
        for item in remaining:
            item.status = "canceled"


@dataclass
class ReduceTermResult:
    """Active rows after a reduce-term advance and the rows it eliminates."""

    active: list[LoanInstallment]
    eliminated: list[LoanInstallment]


def _prorated_first_interest(
    first: LoanInstallment,
    tna: Decimal,
    old_balance: Decimal,
    new_balance: Decimal,
    prepayment_date: date,
) -> Decimal:
    period_end = first.due_date
    period_start = add_months(period_end, -1)
    rate = monthly_rate(tna)
    if prepayment_date <= period_start:
        return _money(new_balance * rate)
    period_days = (period_end - period_start).days
    if period_days <= 0:
        return _money(new_balance * rate)
    days_after = (period_end - prepayment_date).days
    days_before = period_days - days_after
    return _money(
        rate
        * (_dec(old_balance) * days_before + _dec(new_balance) * days_after)
        / Decimal(period_days)
    )


def _reduce_term_rows(
    pending: list[LoanInstallment],
    tna: Decimal,
    old_balance: Decimal,
    new_balance: Decimal,
    prepayment_date: date,
) -> ReduceTermResult:
    """Apply a reduce-term advance to a pending schedule.

    The installment amount is the anchor: the first coupon is prorated when
    the advance happens inside its period, then the same payment is applied to
    the lower balance until the debt is cleared. Coupons that are no longer
    needed are returned as ``eliminated`` so the caller can delete or cancel
    them. The last active coupon absorbs the final adjustment.
    """
    if not pending or new_balance <= 0:
        return ReduceTermResult([], list(pending))

    first = pending[0]
    payment = _dec(first.amount)
    rate = monthly_rate(tna)
    active: list[LoanInstallment] = []
    start_index = 1

    if prepayment_date >= first.due_date:
        # The coupon is already due: keep its amount and interest untouched.
        if new_balance <= _dec(first.capital):
            first.capital = _money(new_balance)
            first.amount = _money(_dec(first.capital) + _dec(first.interest))
            first.balance = _money(0)
            return ReduceTermResult([first], pending[1:])
        first.balance = _money(new_balance - _dec(first.capital))
        active.append(first)
        balance = _dec(first.balance)
    else:
        interest = _prorated_first_interest(first, tna, old_balance, new_balance, prepayment_date)
        if new_balance + interest <= payment:
            first.interest = interest
            first.capital = _money(new_balance)
            first.amount = _money(_dec(first.capital) + interest)
            first.balance = _money(0)
            return ReduceTermResult([first], pending[1:])
        capital = _money(payment - interest)
        if capital <= 0:
            capital = _money(new_balance / Decimal(len(pending)))
        capital = min(capital, new_balance)
        first.interest = interest
        first.capital = capital
        first.amount = _money(_dec(first.capital) + interest)
        first.balance = _money(new_balance - capital)
        active.append(first)
        balance = _dec(first.balance)

    remaining = pending[start_index:]
    for index, item in enumerate(remaining):
        if balance <= 0:
            return ReduceTermResult(active, remaining[index:])
        interest = _money(balance * rate)
        if balance + interest <= payment:
            if balance <= TWO_PLACES * 5 and active:
                # Absorb residual cents into the previous coupon instead of
                # leaving a tiny extra installment.
                last = active[-1]
                last.amount = _money(_dec(last.amount) + balance)
                last.capital = _money(_dec(last.capital) + balance)
                last.balance = _money(0)
                return ReduceTermResult(active, remaining[index:])
            item.interest = interest
            item.capital = _money(balance)
            item.amount = _money(_dec(item.capital) + interest)
            item.balance = _money(0)
            active.append(item)
            return ReduceTermResult(active, remaining[index + 1 :])
        capital = _money(payment - interest)
        if capital <= 0:
            capital = _money(balance / Decimal(len(remaining) - index))
        capital = min(capital, balance)
        item.interest = interest
        item.capital = capital
        item.amount = _money(_dec(item.capital) + interest)
        balance = _money(balance - capital)
        item.balance = balance
        active.append(item)

    if balance > 0 and active:
        # Reducing the balance at the same payment cannot need more coupons
        # than the original schedule. This is a rounding safety net.
        last = active[-1]
        last.capital = _money(_dec(last.capital) + balance)
        last.amount = _money(_dec(last.amount) + balance)
        last.balance = _money(0)
    return ReduceTermResult(active, [])


def create_loan(db: Session, user: User, data: LoanCreate) -> Loan:
    paid = data.paid_installments
    fee_rate = _rate(data.fee_rate)

    if paid == 0:
        balance = _dec(data.principal)  # type: ignore[arg-type]
        principal = balance
        term_total = int(data.term_total)  # type: ignore[arg-type]
        first_due_date = data.first_due_date  # type: ignore[assignment]
        start_date = add_months(first_due_date, -1)
        next_due_date = first_due_date
        remaining = term_total
    else:
        balance = _dec(data.current_balance)
        principal = _dec(data.principal) if data.principal is not None else None
        remaining = int(data.remaining_installments)  # type: ignore[arg-type]
        term_total = paid + remaining
        next_due_date = data.next_due_date  # type: ignore[assignment]
        # ``next_due_date`` is the first unpaid installment. The first due date
        # was ``paid`` months earlier, and the loan itself started one month
        # before that first due date.
        start_date = add_months(next_due_date, -(paid + 1))

    loan = Loan(
        user_id=user.id,
        type=data.type,
        entity=data.entity,
        entity_hmac=_entity_hmac(data.entity),
        unit=data.unit,
        principal=principal,
        current_balance=_money(balance),
        tna=_rate(data.tna),
        tea=_rate(data.tea),
        term_total=term_total,
        paid_installments=paid,
        start_date=start_date,
        next_due_date=next_due_date,
        status="active",
        fee_rate=fee_rate,
        notes=data.notes or "",
    )
    db.add(loan)
    db.flush()

    rows = amortization_rows(balance, loan.tna, remaining)
    snapshot_rows = []
    for offset, row in enumerate(rows):
        number = paid + 1 + offset
        due_date = add_months(next_due_date, offset)
        db.add(
            LoanInstallment(
                loan_id=loan.id,
                number=number,
                due_date=due_date,
                amount=row["amount"],
                capital=row["capital"],
                interest=row["interest"],
                balance=row["balance"],
                status="pending",
            )
        )
        snapshot_rows.append({"number": number, "due_date": due_date, **row})

    loan_schedules.create_snapshot(
        db,
        loan,
        as_of=date.today(),
        rows=snapshot_rows,
        source=loan_schedules.SOURCE_CREATION,
        confidence=loan_schedules.CONFIDENCE_EXACT,
        balance=balance,
        term_total=term_total,
        paid_installments=paid,
        next_due_date=next_due_date,
    )
    db.commit()
    db.refresh(loan)
    return loan


def list_loans(db: Session, user: User, status: str | None = None) -> list[dict]:
    user_ids = scoped_user_ids_for(user.id, db)
    query = (
        db.query(Loan)
        .options(
            selectinload(Loan.installments),
            selectinload(Loan.schedule_snapshots),
        )
        .filter(Loan.user_id.in_(user_ids))
    )
    if status:
        query = query.filter(Loan.status == status)
    loans = query.order_by(Loan.created_at.desc(), Loan.id.desc()).all()

    users = db.query(User).filter(User.id.in_(user_ids)).all()
    names = {row.id: (row.full_name or row.email) for row in users}
    uva = get_cached_uva_rate(db) if any(loan.unit == "UVA" for loan in loans) else None
    return [
        loan_to_response(db, loan, uva=uva, user_name=names.get(loan.user_id)) for loan in loans
    ]


def get_loan(db: Session, user: User, loan_id: int) -> dict:
    loan = _visible_loan(db, user, loan_id)
    uva = get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return loan_to_response(db, loan, uva=uva)


def get_schedule(db: Session, user: User, loan_id: int) -> dict:
    loan = _visible_loan(db, user, loan_id)
    uva = get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return schedule_response(loan, uva)


def update_loan(db: Session, user: User, loan_id: int, data: LoanUpdate) -> Loan:
    loan = _owned_loan(db, user, loan_id)
    changes = data.model_dump(exclude_unset=True)

    if "entity" in changes and changes["entity"] is not None:
        loan.entity = changes["entity"]
        loan.entity_hmac = _entity_hmac(changes["entity"])
    if "notes" in changes and changes["notes"] is not None:
        loan.notes = changes["notes"]

    for field in (
        "current_balance",
        "term_total",
        "paid_installments",
        "next_due_date",
        "fee_rate",
    ):
        if field in changes and changes[field] is not None:
            value = _rate(changes[field]) if field == "fee_rate" else changes[field]
            setattr(loan, field, value)
    for field in ("tna", "tea"):
        if field in changes and changes[field] is not None:
            setattr(loan, field, _rate(changes[field]))

    try:
        validate_tna_tea(loan.tna, loan.tea)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    if loan.term_total < loan.paid_installments:
        raise HTTPException(
            status_code=422,
            detail="term_total no puede ser menor que las cuotas pagas",
        )

    recalculate = any(
        field in changes and changes[field] is not None
        for field in ("current_balance", "term_total", "tna", "tea")
    )
    if recalculate and loan.current_balance > 0:
        _recalculate_pending(loan, loan.current_balance)

    if "paid_installments" in changes and "next_due_date" not in changes:
        next_number = loan.paid_installments + 1
        candidate = next(
            (item for item in loan.installments if item.number == next_number),
            None,
        )
        if candidate is not None:
            loan.next_due_date = candidate.due_date

    db.commit()
    db.refresh(loan)
    return loan


def pay_installment(
    db: Session,
    user: User,
    loan_id: int,
    number: int,
    payload: LoanPayRequest | None,
) -> Loan:
    loan = _owned_loan(db, user, loan_id)
    if loan.status != "active":
        raise HTTPException(status_code=400, detail="El crédito no está activo")

    installment = next(
        (item for item in loan.installments if item.number == number),
        None,
    )
    if installment is None:
        raise HTTPException(status_code=404, detail="Cuota no encontrada")
    if installment.status == "paid":
        raise HTTPException(status_code=400, detail="La cuota ya está paga")
    if installment.status == "canceled":
        raise HTTPException(status_code=400, detail="La cuota está cancelada")

    paid_date = payload.paid_at if payload and payload.paid_at else date.today()
    paid_amount = (
        _dec(payload.paid_amount)
        if payload and payload.paid_amount is not None
        else _dec(installment.amount)
    )
    installment.status = "paid"
    installment.paid_at = datetime.combine(paid_date, time.min)
    installment.paid_amount = _money(paid_amount)
    if loan.unit == "UVA":
        uva = get_cached_uva_rate(db)
        installment.paid_amount_ars = _money(paid_amount * uva.value) if uva is not None else None
    else:
        installment.paid_amount_ars = _money(paid_amount)

    loan.current_balance = max(
        _money(_dec(loan.current_balance) - _dec(installment.capital)),
        _money(0),
    )
    loan.paid_installments = loan.paid_installments + 1

    pending = _pending(loan)
    if pending:
        loan.next_due_date = min(item.due_date for item in pending)
    else:
        loan.status = "paid_off"

    db.commit()
    db.refresh(loan)
    return loan


def update_next_installment(
    db: Session, user: User, loan_id: int, amount: Decimal
) -> tuple[Loan, list[dict]]:
    """Edit only the next pending coupon and rebuild the following ones.

    The interest stays the one already scheduled for that coupon; the total
    amount is split into interest plus capital, and the remaining coupons are
    recalculated over the same dates and count using the new balance.
    """
    loan = _owned_loan(db, user, loan_id)
    if loan.status != "active":
        raise HTTPException(status_code=400, detail="El crédito no está activo")

    pending = _pending(loan)
    if not pending:
        raise HTTPException(status_code=400, detail="El crédito no tiene cuotas pendientes")

    first = pending[0]
    balance = _dec(loan.current_balance)
    interest = _money(first.interest)
    new_amount = _money(amount)
    max_amount = _money(balance + interest)
    if new_amount <= interest:
        raise HTTPException(
            status_code=422,
            detail=(
                f"El monto debe ser mayor que el interés de la próxima cuota ({_money(interest)})"
            ),
        )
    if new_amount > max_amount + TWO_PLACES:
        raise HTTPException(
            status_code=422,
            detail="El monto no puede superar el saldo de capital más el interés",
        )
    if new_amount > max_amount:
        new_amount = max_amount

    capital = _money(new_amount - interest)
    capital = min(capital, balance)
    new_amount = _money(capital + interest)
    remaining = pending[1:]
    if not remaining and capital < balance:
        raise HTTPException(
            status_code=422,
            detail="La última cuota debe cancelar el saldo de capital pendiente",
        )

    first.amount = new_amount
    first.capital = capital
    first.interest = interest
    first.balance = _money(balance - capital)

    if first.balance == 0:
        # The edited coupon now clears the debt; future projections are no
        # longer part of the schedule. Paid rows and the contractual snapshot
        # keep the history.
        for item in remaining:
            db.delete(item)
        loan.term_total = first.number
    else:
        _apply_rows(remaining, amortization_rows(first.balance, loan.tna, len(remaining)))

    db.commit()
    db.refresh(loan)
    uva = get_cached_uva_rate(db) if loan.unit == "UVA" else None
    installments = [
        _installment_response(item, loan.unit, uva)
        for item in sorted(loan.installments, key=lambda row: row.number)
    ]
    return loan, installments


def _prepayment_uva(db: Session, loan: Loan, data: LoanPrepaymentCreate) -> UvaRate | None:
    if loan.unit == "ARS" and data.unit == "UVA":
        raise HTTPException(
            status_code=422,
            detail="Un crédito en ARS sólo acepta adelantos de capital en ARS",
        )
    if loan.unit == "UVA" or data.unit == "UVA":
        return get_uva_rate(db)
    return None


def _prepayment_amounts(
    loan: Loan,
    data: LoanPrepaymentCreate,
    uva: UvaRate | None,
    contract_term_total: int,
) -> tuple[Decimal, Decimal, Decimal, Decimal, Decimal]:
    """Validate the amount and return amount, ARS, fee and balances."""
    if loan.unit == "UVA":
        if uva is None:
            raise HTTPException(
                status_code=503,
                detail="El valor UVA no está disponible en este momento",
            )
        if data.unit == "UVA":
            amount = _money(data.amount)
            amount_ars = _money(amount * uva.value)
        else:
            amount_ars = _money(data.amount)
            amount = _money(amount_ars / uva.value)
    else:
        amount = _money(data.amount)
        amount_ars = amount

    if amount <= 0:
        raise HTTPException(status_code=422, detail="El monto debe ser mayor a cero")
    old_balance = _dec(loan.current_balance)
    if amount > old_balance + TWO_PLACES:
        raise HTTPException(
            status_code=422,
            detail="El monto no puede superar el saldo pendiente",
        )
    if amount > old_balance:
        # Rounding the ARS→UVA conversion can overshoot by one cent. Clamp it
        # instead of rejecting an advance the user meant as "pay it all".
        amount = _money(old_balance)
        if loan.unit == "UVA":
            if uva is None:
                raise HTTPException(
                    status_code=503,
                    detail="El valor UVA no está disponible en este momento",
                )
            amount_ars = _money(amount * uva.value)

    exempt = is_fee_exempt(loan.start_date, contract_term_total, data.date)
    fee = _money(0) if exempt else _money(amount_ars * _dec(loan.fee_rate))
    new_balance = _money(old_balance - amount)
    if new_balance < 0:
        new_balance = _money(0)
    return amount, amount_ars, fee, old_balance, new_balance


def _clone_installments(items: list[LoanInstallment]) -> list[LoanInstallment]:
    return [
        LoanInstallment(
            id=item.id,
            number=item.number,
            due_date=item.due_date,
            amount=item.amount,
            capital=item.capital,
            interest=item.interest,
            balance=item.balance,
            status=item.status,
            paid_at=item.paid_at,
            paid_amount=item.paid_amount,
            paid_amount_ars=item.paid_amount_ars,
        )
        for item in items
    ]


def _capture_schedule(loan: Loan) -> dict[str, Decimal | int]:
    """Snapshot the values the impact contract needs, before or after a change."""
    pending = _pending(loan)
    if not pending:
        return {
            "balance": _money(loan.current_balance),
            "payment": _money(0),
            "next_interest": _money(0),
            "total_interest": _money(0),
            "remaining": 0,
        }
    first = pending[0]
    return {
        "balance": _money(loan.current_balance),
        "payment": _money(first.amount),
        "next_interest": _money(first.interest),
        "total_interest": _money(sum((_dec(item.interest) for item in pending), Decimal(0))),
        "remaining": len(pending),
    }


def _choose_prepayment_strategy(
    loan: Loan,
    pending: list[LoanInstallment],
    old_balance: Decimal,
    new_balance: Decimal,
    prepayment_date: date,
) -> str:
    """Choose reduce_term when it annuls at least one full installment."""
    if new_balance <= 0 or not pending:
        return "reduce_term"
    result = _reduce_term_rows(
        _clone_installments(pending),
        loan.tna,
        old_balance,
        new_balance,
        prepayment_date,
    )
    if result.active and len(result.active) < len(pending):
        return "reduce_term"
    return "reduce_installment"


def _store_prepayment_impact(
    prepayment: LoanPrepayment,
    before: dict[str, Decimal | int],
    after: dict[str, Decimal | int],
    uva: UvaRate | None,
) -> None:
    prepayment.balance_before = _money(before["balance"])
    prepayment.balance_after = _money(after["balance"])
    prepayment.payment_before = _money(before["payment"])
    prepayment.payment_after = _money(after["payment"])
    prepayment.next_interest_before = _money(before["next_interest"])
    prepayment.next_interest_after = _money(after["next_interest"])
    prepayment.interest_saved_next_period = max(
        Decimal(0), _money(before["next_interest"] - after["next_interest"])
    )
    prepayment.remaining_installments_before = int(before["remaining"])
    prepayment.remaining_installments_after = int(after["remaining"])
    prepayment.total_interest_saved = max(
        Decimal(0), _money(before["total_interest"] - after["total_interest"])
    )
    prepayment.uva_value = uva.value if uva is not None else None


def _prepayment_impact(item: LoanPrepayment) -> dict | None:
    if item.balance_before is None:
        return None
    return {
        "balance_before": float(item.balance_before),
        "balance_after": float(item.balance_after or 0),
        "payment_before": float(item.payment_before or 0),
        "payment_after": float(item.payment_after or 0),
        "next_interest_before": float(item.next_interest_before or 0),
        "next_interest_after": float(item.next_interest_after or 0),
        "interest_saved_next_period": float(item.interest_saved_next_period or 0),
        "remaining_installments_before": int(item.remaining_installments_before or 0),
        "remaining_installments_after": int(item.remaining_installments_after or 0),
        "total_interest_saved": float(item.total_interest_saved or 0),
        "uva_value": _float(item.uva_value),
    }


def list_prepayments(db: Session, user: User, loan_id: int) -> list[dict]:
    loan = _visible_loan(db, user, loan_id)
    ordered = sorted(
        loan.prepayments,
        key=lambda item: (item.date, item.created_at, item.id),
        reverse=True,
    )
    return [prepayment_response(item) for item in ordered]


def preview_prepayment(
    db: Session,
    user: User,
    loan_id: int,
    data: LoanPrepaymentCreate,
) -> dict:
    """Calculate an advance without persisting it; used by the projection."""
    loan = _visible_loan(db, user, loan_id)
    if loan.status != "active":
        raise HTTPException(status_code=400, detail="El crédito no está activo")

    uva = _prepayment_uva(db, loan, data)
    contract_term_total = loan_schedules.contract_term_total(loan, db)
    amount, amount_ars, fee, old_balance, new_balance = _prepayment_amounts(
        loan, data, uva, contract_term_total
    )
    installments = _clone_installments(loan.installments)
    pending = sorted(
        (item for item in installments if item.status == "pending"),
        key=lambda item: item.number,
    )
    strategy = _choose_prepayment_strategy(loan, pending, old_balance, new_balance, data.date)
    new_term_total = loan.term_total
    remaining_installments = len(pending)
    end_date = pending[-1].due_date if pending else None
    term_reduction = 0
    eliminated_ids: set[int] = set()

    if new_balance == 0:
        for item in pending:
            item.status = "canceled"
        remaining_installments = 0
        end_date = None
    elif strategy == "reduce_term":
        result = _reduce_term_rows(pending, loan.tna, old_balance, new_balance, data.date)
        eliminated_ids = {id(item) for item in result.eliminated}
        new_term_total = result.active[-1].number if result.active else loan.paid_installments
        term_reduction = max(0, loan.term_total - new_term_total)
        remaining_installments = len(result.active)
        end_date = result.active[-1].due_date if result.active else None
    else:
        _recalculate_after_prepayment(pending, loan.tna, old_balance, new_balance, data.date)

    return {
        "date": data.date,
        "amount": amount,
        "amount_ars": amount_ars,
        "fee": fee,
        "unit": data.unit,
        "strategy": strategy,
        "new_balance": new_balance,
        "new_term_total": new_term_total,
        "remaining_installments": remaining_installments,
        "end_date": end_date,
        "term_reduction": term_reduction,
        "installments": [
            _installment_response(item, loan.unit, uva)
            for item in sorted(installments, key=lambda row: row.number)
            if id(item) not in eliminated_ids
        ],
    }


def create_prepayment(
    db: Session, user: User, loan_id: int, data: LoanPrepaymentCreate
) -> tuple[Loan, LoanPrepayment, list[dict]]:
    loan = _owned_loan(db, user, loan_id)
    if loan.status != "active":
        raise HTTPException(status_code=400, detail="El crédito no está activo")

    uva = _prepayment_uva(db, loan, data)
    contract_term_total = loan_schedules.contract_term_total(loan, db)
    amount, amount_ars, fee, old_balance, new_balance = _prepayment_amounts(
        loan, data, uva, contract_term_total
    )
    before = _capture_schedule(loan)
    pending_before = _pending(loan)
    strategy = _choose_prepayment_strategy(
        loan, pending_before, old_balance, new_balance, data.date
    )

    prepayment = LoanPrepayment(
        loan_id=loan.id,
        date=data.date,
        amount=amount,
        amount_ars=amount_ars,
        fee=fee,
        strategy=strategy,
        notes=data.notes or "",
    )
    db.add(prepayment)
    loan.current_balance = new_balance

    if new_balance == 0:
        for item in _pending(loan):
            item.status = "canceled"
        loan.status = "paid_off"
    elif strategy == "reduce_term":
        result = _reduce_term_rows(_pending(loan), loan.tna, old_balance, new_balance, data.date)
        # Eliminated coupons are future projections that were never charged;
        # the contractual snapshot keeps the original schedule for comparison.
        for item in result.eliminated:
            item.status = "canceled"
            db.delete(item)
        if result.active:
            loan.term_total = result.active[-1].number
            loan.next_due_date = result.active[0].due_date
    else:
        _recalculate_after_prepayment(_pending(loan), loan.tna, old_balance, new_balance, data.date)

    after = _capture_schedule(loan)
    _store_prepayment_impact(prepayment, before, after, uva)

    db.commit()
    db.refresh(loan)
    db.refresh(prepayment)
    return (
        loan,
        prepayment,
        [
            _installment_response(item, loan.unit, uva)
            for item in sorted(loan.installments, key=lambda row: row.number)
        ],
    )


def cancel_loan(db: Session, user: User, loan_id: int, payload: LoanCancelRequest | None) -> Loan:
    loan = _owned_loan(db, user, loan_id)
    for item in _pending(loan):
        item.status = "canceled"
    loan.status = "canceled"

    if payload and payload.notes and payload.notes.strip():
        stamp = (payload.date or date.today()).isoformat()
        entry = f"[{stamp}] {payload.notes.strip()}"
        loan.notes = f"{loan.notes}\n{entry}".strip() if loan.notes else entry

    db.commit()
    db.refresh(loan)
    return loan


def delete_loan(db: Session, user: User, loan_id: int) -> dict:
    """Permanently delete an owner's loan and its cascade-owned history."""
    loan = _owned_loan(db, user, loan_id)
    db.delete(loan)
    db.commit()
    return {"ok": True}


# ── UVA (BCRA) ───────────────────────────────────────────────────────────────


def parse_bcra_uva(payload: dict) -> dict | None:
    """Read the latest UVA value from the BCRA v4 (or legacy v3) response."""
    candidates: list[tuple[date, Decimal]] = []
    for item in payload.get("results") or []:
        rows = item.get("detalle") if isinstance(item, dict) else None
        if not rows:
            rows = [item] if isinstance(item, dict) else []
        for row in rows:
            if not isinstance(row, dict):
                continue
            raw_date = row.get("fecha")
            raw_value = row.get("valor")
            if raw_date is None or raw_value is None:
                continue
            try:
                parsed_date = date.fromisoformat(str(raw_date)[:10])
                parsed_value = _uva_value(raw_value)
            except (TypeError, ValueError):
                continue
            if parsed_value > 0:
                candidates.append((parsed_date, parsed_value))
    if not candidates:
        return None
    latest_date, latest_value = max(candidates, key=lambda row: row[0])
    return {"date": latest_date, "value": latest_value, "source": "BCRA"}


def fetch_bcra_uva() -> dict | None:
    try:
        response = requests.get(BCRA_UVA_URL, timeout=UVA_FETCH_TIMEOUT)
        response.raise_for_status()
        data = parse_bcra_uva(response.json())
        if data is None:
            logger.warning("BCRA returned no UVA values")
        return data
    except Exception as exc:
        logger.warning("BCRA UVA rate unavailable: %s", exc)
        return None


def save_uva_rate(db: Session, data: dict) -> UvaRate:
    row = db.query(UvaRate).filter(UvaRate.date == data["date"]).first()
    if row is None:
        row = UvaRate(
            date=data["date"],
            value=_uva_value(data["value"]),
            source=data.get("source") or "BCRA",
            fetched_at=datetime.utcnow(),
        )
        db.add(row)
    else:
        row.value = _uva_value(data["value"])
        row.source = data.get("source") or "BCRA"
        row.fetched_at = datetime.utcnow()
    db.flush()
    return row


def get_cached_uva_rate(db: Session) -> UvaRate | None:
    return db.query(UvaRate).order_by(UvaRate.date.desc()).first()


def get_uva_rate(db: Session) -> UvaRate:
    cached = get_cached_uva_rate(db)
    if cached is not None:
        return cached
    fetched = fetch_bcra_uva()
    if fetched is None:
        raise HTTPException(
            status_code=503,
            detail="No hay valor de UVA disponible; BCRA no respondió",
        )
    row = save_uva_rate(db, fetched)
    db.commit()
    db.refresh(row)
    return row


def refresh_uva_rate(db: Session) -> UvaRate | None:
    """Task entry point: upsert the latest BCRA value, keep the cache on failure."""
    fetched = fetch_bcra_uva()
    if fetched is None:
        return get_cached_uva_rate(db)
    row = save_uva_rate(db, fetched)
    db.commit()
    db.refresh(row)
    return row


def refresh_uva_now(db: Session) -> tuple[UvaRate | None, bool]:
    """Admin/manual refresh. Returns the row and whether BCRA answered."""
    fetched = fetch_bcra_uva()
    if fetched is None:
        return get_cached_uva_rate(db), False
    row = save_uva_rate(db, fetched)
    db.commit()
    db.refresh(row)
    return row, True


def ensure_uva_rate_cached(db: Session | None = None) -> None:
    """Populate the UVA cache once when the app starts with an empty table.

    The monthly task keeps it fresh afterwards. This bootstrap is what makes a
    fresh deploy show ARS valuations immediately instead of waiting for day 1.
    """
    owns_session = db is None
    session = db or SessionLocal()
    try:
        if get_cached_uva_rate(session) is not None:
            return
        fetched = fetch_bcra_uva()
        if fetched is None:
            logger.warning("UVA bootstrap: BCRA did not return a value")
            return
        save_uva_rate(session, fetched)
        if owns_session:
            session.commit()
        else:
            session.flush()
    except Exception as exc:
        logger.warning("UVA bootstrap failed: %s", exc)
        if owns_session:
            session.rollback()
    finally:
        if owns_session:
            session.close()
