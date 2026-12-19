"""HTTP layer for the loans feature.

Reads are scoped to the user's accepted family group; every mutation goes
through an owner-only query and returns 404 (not 403) for foreign loans.
"""

from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas.loans import (
    LoanCancelRequest,
    LoanCreate,
    LoanInstallmentUpdateResponse,
    LoanNextInstallmentUpdate,
    LoanPayRequest,
    LoanPrepaymentCreate,
    LoanPrepaymentItem,
    LoanPrepaymentPreviewResponse,
    LoanPrepaymentResponse,
    LoanPrepaymentUpdate,
    LoanProjectionResponse,
    LoanResponse,
    LoanScheduleResponse,
    LoanStatus,
    LoanUpdate,
    UvaRateResponse,
)
from app.services import loan_projection
from app.services import loans as loans_service
from app.services.auth import get_current_user

router = APIRouter(prefix="/loans", tags=["loans"])
uva_router = APIRouter(prefix="/uva", tags=["uva"])


@router.get(
    "",
    response_model=list[LoanResponse],
    summary="List loans",
    description="Loans owned by the user and by accepted members of their family group.",
)
def list_loans(
    status: LoanStatus | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.list_loans(db, current_user, status)


@router.post(
    "",
    response_model=LoanResponse,
    status_code=201,
    summary="Create a loan",
    description=(
        "Creates a new loan from its principal or an already-started loan from "
        "its current balance, and generates the French amortization schedule."
    ),
)
def create_loan(
    payload: LoanCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan = loans_service.create_loan(db, current_user, payload)
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return loans_service.loan_to_response(
        db,
        loan,
        uva=uva,
        user_name=current_user.full_name or current_user.email,
    )


@router.get(
    "/{loan_id}",
    response_model=LoanResponse,
    summary="Get a loan",
    description="Returns a loan visible to the user's family group.",
)
def get_loan(
    loan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.get_loan(db, current_user, loan_id)


@router.put(
    "/{loan_id}",
    response_model=LoanResponse,
    summary="Update a loan",
    description=(
        "Updates the loan conditions. Changing the balance, term or rates "
        "recalculates pending installments without touching paid ones."
    ),
)
def update_loan(
    loan_id: int,
    payload: LoanUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan = loans_service.update_loan(db, current_user, loan_id, payload)
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return loans_service.loan_to_response(
        db,
        loan,
        uva=uva,
        user_name=current_user.full_name or current_user.email,
    )


@router.get(
    "/{loan_id}/schedule",
    response_model=LoanScheduleResponse,
    summary="Get the amortization schedule",
    description="Full schedule; UVA loans include the ARS estimate for every installment.",
)
def get_schedule(
    loan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.get_schedule(db, current_user, loan_id)


@router.get(
    "/{loan_id}/projection",
    response_model=LoanProjectionResponse,
    summary="Project the contractual and actual loan schedule",
    description=(
        "Compares the contractual snapshot from the loan load date with the real "
        "history plus an optional monthly extra capital advance. The plan is a "
        "simulation and never mutates the loan."
    ),
)
def get_projection(
    loan_id: int,
    monthly_extra: Decimal = Query(default=Decimal("0"), ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loan_projection.get_projection(db, current_user, loan_id, monthly_extra)


@router.post(
    "/{loan_id}/installments/{number}/pay",
    response_model=LoanResponse,
    summary="Mark an installment as paid",
    description="Only the owner can pay. Paying twice is rejected.",
)
def pay_installment(
    loan_id: int,
    number: int,
    payload: LoanPayRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan = loans_service.pay_installment(db, current_user, loan_id, number, payload)
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return loans_service.loan_to_response(
        db,
        loan,
        uva=uva,
        user_name=current_user.full_name or current_user.email,
    )


@router.patch(
    "/{loan_id}/installments/next",
    response_model=LoanInstallmentUpdateResponse,
    summary="Update the next pending installment",
    description=(
        "Only the next pending coupon can be edited. The interest stays as "
        "scheduled, the amount difference is imputed to capital and the following "
        "coupons are recalculated with the same dates and count."
    ),
)
def update_next_installment(
    loan_id: int,
    payload: LoanNextInstallmentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan, installments = loans_service.update_next_installment(
        db, current_user, loan_id, payload.amount
    )
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return {
        "loan": loans_service.loan_to_response(
            db,
            loan,
            uva=uva,
            user_name=current_user.full_name or current_user.email,
        ),
        "installments": installments,
    }


@router.get(
    "/{loan_id}/prepayments",
    response_model=list[LoanPrepaymentItem],
    summary="List capital advances",
    description="Capital advances for a loan visible to the user's family group.",
)
def list_prepayments(
    loan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.list_prepayments(db, current_user, loan_id)


@router.post(
    "/{loan_id}/prepayments/preview",
    response_model=LoanPrepaymentPreviewResponse,
    summary="Preview a capital advance",
    description=(
        "Calculates the rule-B schedule after a capital advance without persisting it. "
        "Used by the projection to compare the real schedule with a scenario."
    ),
)
def preview_prepayment(
    loan_id: int,
    payload: LoanPrepaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.preview_prepayment(db, current_user, loan_id, payload)


@router.post(
    "/{loan_id}/prepayments",
    response_model=LoanPrepaymentResponse,
    status_code=201,
    summary="Register a partial prepayment",
    description=(
        "Imputes the amount to capital, keeps the term and dates, and recalculates "
        "future installments. A full prepayment closes the loan."
    ),
)
def create_prepayment(
    loan_id: int,
    payload: LoanPrepaymentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan, prepayment, installments = loans_service.create_prepayment(
        db, current_user, loan_id, payload
    )
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return {
        "loan": loans_service.loan_to_response(
            db,
            loan,
            uva=uva,
            user_name=current_user.full_name or current_user.email,
        ),
        "prepayment": loans_service.prepayment_response(prepayment),
        "installments": installments,
    }


@router.put(
    "/{loan_id}/prepayments/{prepayment_id}",
    response_model=LoanPrepaymentResponse,
    summary="Edit a capital advance",
    description=(
        "Updates the date, amount or notes of an owner's capital advance and "
        "replays the loan history so later payments and advances stay consistent."
    ),
)
def update_prepayment(
    loan_id: int,
    prepayment_id: int,
    payload: LoanPrepaymentUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan, prepayment, installments = loans_service.update_prepayment(
        db, current_user, loan_id, prepayment_id, payload
    )
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return {
        "loan": loans_service.loan_to_response(
            db,
            loan,
            uva=uva,
            user_name=current_user.full_name or current_user.email,
        ),
        "prepayment": loans_service.prepayment_response(prepayment),
        "installments": installments,
    }


@router.delete(
    "/{loan_id}/prepayments/{prepayment_id}",
    summary="Delete a capital advance",
    description=(
        "Permanently deletes an owner's capital advance and replays the loan "
        "history so later payments and advances stay consistent."
    ),
)
def delete_prepayment(
    loan_id: int,
    prepayment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.delete_prepayment(db, current_user, loan_id, prepayment_id)


@router.post(
    "/{loan_id}/cancel",
    response_model=LoanResponse,
    summary="Cancel a loan manually",
    description="Marks pending installments as canceled and leaves paid ones untouched.",
)
def cancel_loan(
    loan_id: int,
    payload: LoanCancelRequest | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    loan = loans_service.cancel_loan(db, current_user, loan_id, payload)
    uva = loans_service.get_cached_uva_rate(db) if loan.unit == "UVA" else None
    return loans_service.loan_to_response(
        db,
        loan,
        uva=uva,
        user_name=current_user.full_name or current_user.email,
    )


@router.delete(
    "/{loan_id}",
    summary="Delete a loan",
    description=(
        "Permanently deletes an owner's loan together with its installments, "
        "capital advances and schedule snapshots. Foreign loans return 404."
    ),
)
def delete_loan(
    loan_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return loans_service.delete_loan(db, current_user, loan_id)


@uva_router.get(
    "/rate",
    response_model=UvaRateResponse,
    summary="Get the latest UVA value",
    description="Returns the cached BCRA value; fetches it once when the cache is empty.",
)
def get_uva_rate(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = loans_service.get_uva_rate(db)
    return {
        "date": row.date,
        "value": float(row.value),
        "source": row.source,
        "fetched_at": row.fetched_at,
    }
