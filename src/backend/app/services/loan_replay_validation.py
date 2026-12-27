"""Validation of replayed loan schedules against the persisted loan state.

Extracted from the loan service so replay checks stay reusable and
``loans.py`` remains within the file-size ratchet.
"""

from __future__ import annotations

from decimal import Decimal

from app.domain.loans._decimal import _dec
from app.models import Loan


class PrepaymentReplayError(Exception):
    """Raised when a prepayment edit/delete cannot rebuild a consistent schedule."""

    def __init__(self, detail: str, status_code: int = 409) -> None:
        super().__init__(detail)
        self.detail = detail
        self.status_code = status_code


def _assert_replay_matches_current(loan: Loan, state: Loan) -> None:
    tolerance = Decimal("0.01")
    if abs(_dec(loan.tna) - _dec(state.tna)) > Decimal("0.0001"):
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    if abs(_dec(loan.current_balance) - _dec(state.current_balance)) > tolerance:
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    if int(loan.term_total) != int(state.term_total):
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    if int(loan.paid_installments) != int(state.paid_installments):
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    if loan.next_due_date != state.next_due_date:
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    if loan.status != "canceled" and loan.status != state.status:
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )

    db_rows = sorted(loan.installments, key=lambda item: int(item.number))
    replay_rows = sorted(state.installments, key=lambda item: int(item.number))
    if [int(row.number) for row in db_rows] != [int(row.number) for row in replay_rows]:
        raise PrepaymentReplayError(
            "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
        )
    for db_row, replay_row in zip(db_rows, replay_rows, strict=True):
        if db_row.due_date != replay_row.due_date:
            raise PrepaymentReplayError(
                "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
            )
        for db_value, replay_value in (
            (db_row.amount, replay_row.amount),
            (db_row.capital, replay_row.capital),
            (db_row.interest, replay_row.interest),
            (db_row.balance, replay_row.balance),
        ):
            if abs(_dec(db_value) - _dec(replay_value)) > tolerance:
                raise PrepaymentReplayError(
                    "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
                )
        if db_row.status == "paid":
            if replay_row.status != "paid":
                raise PrepaymentReplayError(
                    "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
                )
        elif loan.status == "canceled":
            if replay_row.status == "paid":
                raise PrepaymentReplayError(
                    "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
                )
        elif db_row.status != replay_row.status:
            raise PrepaymentReplayError(
                "El crédito tiene cambios manuales que impiden recalcular los adelantos automáticamente."
            )
