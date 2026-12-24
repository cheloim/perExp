"""Contractual vs real/planned projection for a loan.

The contractual line comes from the immutable snapshot captured at load time.
The actual line replays registered payments and advances, then simulates the
future: the stored schedule plus an optional extra capital advance applied at
every due date. The extra is a separate operation from the coupon and uses the
same reduce-term rule as a real advance; it never mutates the loan.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from sqlalchemy.orm import Session

from app.domain.loans._decimal import _dec, _float, _money
from app.domain.loans.payloads import payload_as_of
from app.domain.loans.projection import collapse_points, contractual_series, point
from app.models import Loan, User
from app.services import loan_schedules
from app.services.loans import (
    _clone_installments,
    _pending,
    _reduce_term_rows,
    _visible_loan,
    get_cached_uva_rate,
)

ZERO = Decimal("0")


def _actual_history(
    loan: Loan, payload: dict, today: date
) -> tuple[list[dict], Decimal, str | None]:
    as_of = min(payload_as_of(payload), today)
    balance = _dec(payload["balance"])
    events: list[tuple[date, int, int, str, Decimal, Decimal]] = []

    for item in loan.installments:
        if item.status != "paid":
            continue
        event_date = item.paid_at.date() if item.paid_at is not None else item.due_date
        if event_date < as_of:
            continue
        events.append(
            (
                min(event_date, today),
                0,
                item.number,
                "payment",
                _dec(item.capital),
                _dec(item.interest),
            )
        )

    for prepayment in loan.prepayments:
        event_date = max(as_of, min(prepayment.date, today))
        events.append(
            (
                event_date,
                1,
                prepayment.id or 0,
                "prepayment",
                _dec(prepayment.amount),
                ZERO,
            )
        )

    events.sort(key=lambda event: (event[0], event[1], event[2]))
    points = [point(as_of, balance, int(payload["paid_installments"]))]
    history_interest = ZERO
    for event_date, _order, number, kind, amount, interest in events:
        balance = _money(max(ZERO, balance - amount))
        if kind == "payment":
            history_interest += interest
        points.append(point(event_date, balance, number if kind == "payment" else None))

    current = _dec(loan.current_balance)
    warning = None
    if abs(balance - current) > Decimal("0.01"):
        warning = (
            "El saldo actual no coincide con el historial de pagos y adelantos; "
            "la línea real se ancla al saldo actual."
        )
        balance = current
    if not points or points[-1]["date"] < today:
        points.append(point(today, current, None))
    else:
        points[-1] = point(today, current, points[-1].get("installment"))
    return collapse_points(points), _money(history_interest), warning


def _plan_series(
    loan: Loan, monthly_extra: Decimal, today: date
) -> tuple[list[dict], Decimal, int, date | None, float, float | None]:
    pending = _pending(loan)
    if not pending:
        return [point(today, loan.current_balance, None)], ZERO, 0, None, 0.0, None

    rows = _clone_installments(pending)
    payment = _dec(rows[0].amount)
    balance = _dec(loan.current_balance)
    points = [point(today, balance, None)]
    plan_interest = ZERO
    count = 0
    last_date: date | None = None
    last_amount: Decimal | None = None

    while rows:
        effective = max(rows[0].due_date, today)
        group = []
        while rows and max(rows[0].due_date, today) == effective:
            group.append(rows.pop(0))

        for item in group:
            capital = min(_dec(item.capital), balance)
            interest = _dec(item.interest)
            balance = _money(max(ZERO, balance - capital))
            plan_interest += interest
            count += 1
            last_amount = _money(capital + interest)
            last_date = effective
            if balance <= 0:
                break

        if balance <= 0:
            points.append(point(effective, ZERO, None))
            break

        if monthly_extra > 0:
            advance = min(monthly_extra, balance)
            new_balance = _money(balance - advance)
            if new_balance <= 0:
                points.append(point(effective, ZERO, None))
                break
            result = _reduce_term_rows(
                rows,
                _dec(loan.tna),
                balance,
                new_balance,
                effective,
            )
            rows = result.active
            balance = new_balance

        points.append(point(effective, balance, None))

    return (
        points,
        _money(plan_interest),
        count,
        last_date,
        float(payment),
        _float(last_amount),
    )


def get_projection(
    db: Session,
    user: User,
    loan_id: int,
    monthly_extra: Decimal = ZERO,
) -> dict:
    loan = _visible_loan(db, user, loan_id)
    existing = loan_schedules.get_snapshot(loan, db)
    snapshot = loan_schedules.ensure_snapshot(db, loan)
    if existing is None:
        # A GET may create the lazy fallback for a loan that predates the
        # snapshot table; persist it so the warning is stable.
        db.commit()
        db.refresh(snapshot)

    today = date.today()
    payload = snapshot.payload
    contractual = contractual_series(payload, today)
    history, history_interest, actual_warning = _actual_history(loan, payload, today)
    future, future_interest, remaining, end_date, payment, final_amount = _plan_series(
        loan, ZERO, today
    )
    plan = None
    if monthly_extra > 0:
        plan_points, plan_interest, plan_remaining, plan_end, plan_payment, plan_final = (
            _plan_series(loan, monthly_extra, today)
        )
        plan = {
            "points": plan_points,
            "end_date": plan_end,
            "payment": plan_payment,
            "total_interest": float(_money(history_interest + plan_interest)),
            "remaining_interest": float(plan_interest),
            "remaining_installments": plan_remaining,
            "final_installment_amount": plan_final,
        }
    uva = get_cached_uva_rate(db) if loan.unit == "UVA" else None

    return {
        "loan_id": loan.id,
        "unit": loan.unit,
        "uva_value": float(uva.value) if uva is not None else None,
        "uva_date": uva.date if uva is not None else None,
        "monthly_extra": float(monthly_extra),
        "snapshot": {
            "kind": snapshot.kind,
            "source": snapshot.source,
            "confidence": snapshot.confidence,
            "as_of": snapshot.as_of,
            "warning": snapshot.warning,
        },
        "contractual": contractual,
        "actual": {
            "history": history,
            "future": future,
            "end_date": end_date,
            "payment": payment,
            "total_interest": float(_money(history_interest + future_interest)),
            "remaining_interest": float(future_interest),
            "remaining_installments": remaining,
            "final_installment_amount": final_amount,
            "warning": actual_warning,
        },
        "plan": plan,
    }
