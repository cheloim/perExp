"""Expenses router — HTTP layer for listing, stats, and expense mutations.

Business logic and database queries live in ``app.services.expense_*``; this
module only declares the endpoints, request/response models, and delegates.
"""

from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User
from app.schemas import ExpenseCreate, ExpenseResponse, ExpenseUpdate
from app.services import (
    expense_bulk,
    expense_helpers,
    expense_mutations,
    expense_queries,
    expense_stats,
)
from app.services.auth import get_current_user

router = APIRouter(prefix="/expenses", tags=["expenses"])

# Backwards-compatible aliases: these helpers used to live in this module.
_assign_tags = expense_helpers.assign_tags
_invalidate_expense_cache = expense_helpers.invalidate_expense_cache
_delete_linked_scheduled_expenses = expense_helpers.delete_linked_scheduled_expenses
_derive_account_from_tags = expense_helpers.derive_account_from_tags
_track_merchant_preference = expense_helpers.track_merchant_preference
_first_name = expense_stats._first_name


@router.get(
    "",
    response_model=list[ExpenseResponse],
    summary="List expenses",
    description="Returns expenses for the user's family group with filters for date range, category, bank, person, card type, installment status, account, and free-text search. Ordering by date or amount happens in SQL, after filtering and before pagination.",
)
def get_expenses(
    date_from: date | None = None,
    date_to: date | None = None,
    month: str | None = None,
    category_id: int | None = None,
    category_ids: str | None = None,
    uncategorized: bool = False,
    bank: str | None = None,
    person: str | None = None,
    card: str | None = None,
    card_type: str | None = None,
    installment: bool | None = None,
    account: str | None = None,
    account_id: int | None = None,
    tag_id: int | None = None,
    untagged: bool = False,
    cuenta_id: int | None = None,
    sin_cuenta: bool = False,
    search: str | None = None,
    sort: Literal["date", "amount", "category"] = "date",
    direction: Literal["asc", "desc"] = "desc",
    skip: int = 0,
    limit: int = 200,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_queries.list_expenses(
        db,
        current_user.id,
        date_from=date_from,
        date_to=date_to,
        month=month,
        category_id=category_id,
        category_ids=category_ids,
        uncategorized=uncategorized,
        bank=bank,
        person=person,
        card=card,
        card_type=card_type,
        installment=installment,
        account=account,
        account_id=account_id,
        tag_id=tag_id,
        untagged=untagged,
        cuenta_id=cuenta_id,
        sin_cuenta=sin_cuenta,
        search=search,
        sort=sort,
        direction=direction,
        skip=skip,
        limit=limit,
    )


@router.get(
    "/uncategorized-count",
    summary="Count uncategorized expenses",
    description="Returns the number of uncategorized expenses for the user's group and creates a notification if any exist.",
)
def get_uncategorized_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Check for uncategorized expenses and create notification if any exist."""
    return expense_queries.uncategorized_count(db, current_user.id)


@router.get(
    "/distinct-values",
    summary="Get distinct filter values",
    description="Returns sorted lists of unique banks, persons, and card names from the user's group cards for filter dropdowns.",
)
def get_distinct_values(
    db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    return expense_queries.distinct_filter_values(db, current_user.id)


@router.get(
    "/card-options",
    summary="Get card selection options",
    description="Returns card options grouped by person and bank, with holder names deduplicated via fuzzy matching.",
)
def get_card_options(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return expense_queries.card_options(db, current_user.id)


@router.get(
    "/check-duplicate",
    summary="Check for duplicate expense",
    description="Checks whether an expense with the same date, amount, description (or transaction ID) already exists.",
)
def check_duplicate(
    exp_date: date = Query(..., alias="date"),
    amount: float = Query(...),
    description: str = Query(...),
    transaction_id: str | None = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_queries.check_duplicate(
        db,
        current_user.id,
        exp_date,
        amount,
        description,
        transaction_id,
    )


@router.post(
    "",
    response_model=ExpenseResponse,
    summary="Create an expense",
    description="Creates a new expense with auto-categorization, duplicate detection, and validation for income and account requirements.",
)
def create_expense(
    expense: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_mutations.create_expense_record(db, current_user.id, expense)


@router.put(
    "/{exp_id}",
    response_model=ExpenseResponse,
    summary="Update an expense",
    description="Updates an existing expense's fields. Tracks merchant category preferences when the category is manually changed.",
)
def update_expense(
    exp_id: int,
    expense: ExpenseUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_mutations.update_expense_record(db, current_user.id, exp_id, expense)


@router.post(
    "/bulk-delete",
    summary="Bulk delete expenses",
    description="Deletes multiple expenses by ID in a single request. Only deletes expenses owned by the current user.",
)
def bulk_delete_expenses(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_bulk.bulk_delete_expenses(db, current_user.id, payload)


@router.delete(
    "/all",
    summary="Delete all user expenses",
    description="Deletes all expenses for the current user. Requires a confirmation payload with 'DELETE_ALL'.",
)
def delete_all_expenses(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_bulk.delete_all_expenses(db, current_user.id, payload)


@router.delete(
    "/{exp_id}",
    summary="Delete an expense",
    description="Deletes a single expense owned by the current user.",
)
def delete_expense(
    exp_id: int, db: Session = Depends(get_db), current_user: User = Depends(get_current_user)
):
    expense_mutations.delete_expense_record(db, current_user.id, exp_id)
    return {"ok": True}


@router.patch(
    "/bulk-update",
    summary="Bulk update expense fields",
    description="Updates category, card, or account for multiple expenses at once by their IDs.",
)
def bulk_update_expenses(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_bulk.bulk_update_expenses(db, current_user.id, payload)


@router.post(
    "/bulk-category",
    summary="Bulk update category",
    description="Assigns or clears the category for multiple expenses in a single request.",
)
def bulk_update_category(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_bulk.bulk_update_category(db, current_user.id, payload)


@router.post(
    "/bulk-tags",
    summary="Bulk assign tags",
    description="Assigns or removes tags for multiple expenses at once. Supports 'add', 'remove', or 'replace' mode.",
)
def bulk_update_tags(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_bulk.bulk_update_tags(db, current_user.id, payload)


@router.post(
    "/detect-installments",
    summary="Detect installments",
    description="Scans expenses for installment patterns and groups missing installment references.",
)
def detect_installments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return expense_mutations.detect_installments(db, current_user.id)


class ExpenseStatsResponse(BaseModel):
    total: float
    count: int
    avg: float
    last_used: str | None


@router.get(
    "/stats",
    response_model=ExpenseStatsResponse,
    summary="Get expense statistics",
    description="Returns total, count, average, and last-used date for expenses, optionally filtered by month, card, bank, or account.",
)
def get_expense_stats(
    month: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    category_id: int | None = None,
    category_ids: str | None = None,
    uncategorized: bool = False,
    bank: str | None = None,
    person: str | None = None,
    card: str | None = None,
    card_type: str | None = None,
    installment: bool | None = None,
    account: str | None = None,
    account_id: int | None = None,
    tag_id: int | None = None,
    untagged: bool = False,
    cuenta_id: int | None = None,
    sin_cuenta: bool = False,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    stats = expense_stats.expense_stats(
        db,
        current_user.id,
        month=month,
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        category_ids=category_ids,
        uncategorized=uncategorized,
        bank=bank,
        person=person,
        card=card,
        card_type=card_type,
        installment=installment,
        account=account,
        account_id=account_id,
        tag_id=tag_id,
        untagged=untagged,
        cuenta_id=cuenta_id,
        sin_cuenta=sin_cuenta,
        search=search,
    )
    return ExpenseStatsResponse(**stats)


class CategoryBreakdownItem(BaseModel):
    category_id: int | None
    category_name: str
    category_color: str | None
    total: float
    count: int


@router.get(
    "/by-category",
    response_model=list[CategoryBreakdownItem],
    summary="Expenses breakdown by category",
    description="Returns expense totals grouped by category, optionally filtered by month, card, or account.",
)
def get_expenses_by_category(
    month: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    category_id: int | None = None,
    category_ids: str | None = None,
    uncategorized: bool = False,
    bank: str | None = None,
    person: str | None = None,
    card: str | None = None,
    card_type: str | None = None,
    installment: bool | None = None,
    account: str | None = None,
    account_id: int | None = None,
    tag_id: int | None = None,
    untagged: bool = False,
    cuenta_id: int | None = None,
    sin_cuenta: bool = False,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = expense_stats.expenses_by_category(
        db,
        current_user.id,
        month=month,
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        category_ids=category_ids,
        uncategorized=uncategorized,
        bank=bank,
        person=person,
        card=card,
        card_type=card_type,
        installment=installment,
        account=account,
        account_id=account_id,
        tag_id=tag_id,
        untagged=untagged,
        cuenta_id=cuenta_id,
        sin_cuenta=sin_cuenta,
        search=search,
    )
    return [CategoryBreakdownItem(**row) for row in rows]


class PersonBreakdownItem(BaseModel):
    person: str
    total: float
    count: int


@router.get(
    "/by-person",
    response_model=list[PersonBreakdownItem],
    summary="Expenses breakdown by person",
    description="Returns expense totals grouped by card holder (first name), optionally filtered by month.",
)
def get_expenses_by_person(
    month: str | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    category_id: int | None = None,
    category_ids: str | None = None,
    uncategorized: bool = False,
    bank: str | None = None,
    person: str | None = None,
    card: str | None = None,
    card_type: str | None = None,
    installment: bool | None = None,
    account: str | None = None,
    account_id: int | None = None,
    tag_id: int | None = None,
    untagged: bool = False,
    cuenta_id: int | None = None,
    sin_cuenta: bool = False,
    search: str | None = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = expense_stats.expenses_by_person(
        db,
        current_user.id,
        month=month,
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        category_ids=category_ids,
        uncategorized=uncategorized,
        bank=bank,
        person=person,
        card=card,
        card_type=card_type,
        installment=installment,
        account=account,
        account_id=account_id,
        tag_id=tag_id,
        untagged=untagged,
        cuenta_id=cuenta_id,
        sin_cuenta=sin_cuenta,
        search=search,
    )
    return [PersonBreakdownItem(**row) for row in rows]


class TrendItem(BaseModel):
    month: str
    total: float
    count: int


@router.get(
    "/trend",
    response_model=list[TrendItem],
    summary="Get expense trend",
    description="Returns monthly expense totals and counts for the last N months to visualize spending trends.",
)
def get_expenses_trend(
    months: int = 6,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = expense_stats.expenses_trend(db, current_user.id, months)
    return [TrendItem(**row) for row in rows]
