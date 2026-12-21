"""Single-record expense mutations (create, update, delete) for the API."""

from __future__ import annotations

import json
import re
import uuid
from datetime import date
from typing import cast

import pandas as pd
from fastapi import HTTPException
from sqlalchemy.orm import Session, joinedload, selectinload

from app.metrics import EXPENSES_CREATED
from app.models import Account, Card, Category, Expense, ExpenseTag, Notification, Tag
from app.schemas import ExpenseCreate, ExpenseUpdate
from app.services import fx
from app.services.access import scoped_user_ids_for
from app.services.categorization import auto_categorize, is_income_category
from app.services.date_utils import _normalize_date_str
from app.services.encryption import compute_hmac
from app.services.expense_helpers import (
    assign_tags,
    delete_linked_scheduled_expenses,
    derive_account_from_tags,
    invalidate_expense_cache,
)
from app.services.expense_update import ExpenseEditError, update_expense_checked
from app.services.import_utils import _is_duplicate, _normalize_text
from app.services.installments import create_future_installments, split_installments
from app.services.money import format_money
from app.services.notify import notification_excerpt
from app.services.tag_sync import sync_category_tag


def create_expense_record(db: Session, user_id: int, expense: ExpenseCreate) -> Expense:
    data = expense.model_dump()

    # Extract API-only fields (not columns on Expense)
    installment_mode = data.pop("installment_mode", "none")
    tag_ids = data.pop("tag_ids", None) or []

    # Installments: the API can receive either the purchase total or the value
    # of the current installment. Calculate the amount before duplicate checks
    # so a 12-installment purchase is not compared against its total.
    future_amounts: list[tuple[int, float]] = []
    installment_total = data.get("installment_total")
    installment_number = data.get("installment_number") or 1
    if installment_mode in {"total", "current"}:
        if not installment_total or installment_total < 2 or installment_total > 60:
            raise HTTPException(422, "El total de cuotas debe estar entre 2 y 60.")
        if installment_number < 1 or installment_number > installment_total:
            raise HTTPException(422, "La cuota actual debe estar entre 1 y el total de cuotas.")
        data["installment_number"] = installment_number
        data["installment_total"] = installment_total
        data["installment_group_id"] = data.get("installment_group_id") or str(uuid.uuid4())
        data["amount"] = abs(data["amount"])
        if installment_mode == "total":
            try:
                plan = split_installments(
                    data["amount"], installment_total, start=installment_number
                )
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from exc
            data["amount"] = plan[0][1]
            future_amounts = plan[1:]
        else:
            future_amounts = [
                (number, data["amount"])
                for number in range(installment_number + 1, installment_total + 1)
            ]
    else:
        data["amount"] = abs(data["amount"])

    if _is_duplicate(
        db,
        expense.date,
        data["amount"],
        expense.description,
        expense.transaction_id,
        user_id=user_id,
    ):
        raise HTTPException(409, "Ya existe un gasto con la misma fecha, monto y descripción.")

    # Auto-derive card_id/account_id from tags if not explicitly set
    if tag_ids and not data.get("card_id") and not data.get("account_id"):
        tags_for_derive = db.query(Tag).filter(Tag.id.in_(tag_ids), Tag.user_id == user_id).all()
        derived_card, derived_account = derive_account_from_tags(tags_for_derive)
        if derived_card and not data.get("card_id"):
            data["card_id"] = derived_card
        if derived_account and not data.get("account_id"):
            data["account_id"] = derived_account

    # Auto-categorize if needed
    if data.get("category_id") is None:
        cats = db.query(Category).filter(Category.user_id == user_id).all()
        data["category_id"] = auto_categorize(data["description"], cats)

    # Detect if this is income based on category parent
    data["is_income"] = is_income_category(data.get("category_id"), db)

    # Normalize description
    if data.get("description"):
        data["description"] = _normalize_text(data["description"])
        data["description_hmac"] = compute_hmac(data["description"])

    # Note: account_required validation removed (Issue 199).
    # Cards/accounts are now optional; tags are the primary classification.

    # Validate card belongs to user
    if data.get("card_id"):
        card = (
            db.query(Card)
            .filter(
                Card.id == data["card_id"],
                Card.user_id == user_id,
            )
            .first()
        )
        if not card:
            raise HTTPException(404, "Tarjeta no encontrada")

        # Auto-asign account_id if card has linked account
        if card.linked_account_id and not data.get("account_id"):
            data["account_id"] = card.linked_account_id

    # Validate account belongs to user
    if data.get("account_id"):
        account = (
            db.query(Account)
            .filter(
                Account.id == data["account_id"],
                Account.user_id == user_id,
            )
            .first()
        )
        if not account:
            raise HTTPException(404, "Cuenta no encontrada")

    # Validate category belongs to user (issue #481: same primitive as the
    # card/account checks above — a foreign id would leak its name)
    if data.get("category_id"):
        category = (
            db.query(Category)
            .filter(
                Category.id == data["category_id"],
                Category.user_id == user_id,
            )
            .first()
        )
        if not category:
            raise HTTPException(404, "Categoría no encontrada")

    db_exp = Expense(**data, user_id=user_id)
    db.add(db_exp)
    fx.apply_rate_to_expense(db, db_exp)
    db.flush()
    if future_amounts:
        create_future_installments(
            db,
            expense=db_exp,
            installment_total=installment_total or 0,
            amounts=future_amounts,
        )
    db.commit()
    db.refresh(db_exp)

    sync_category_tag(db, db_exp, db_exp.category_id)

    if tag_ids:
        uid_list = scoped_user_ids_for(user_id, db)
        assign_tags(db_exp.id, tag_ids, user_id, db, uid_list)
        db.commit()

    # Link to recurring expense if matches
    from app.services.recurring_linker import link_to_recurring

    link_to_recurring(db_exp.id, db_exp.description, user_id, db)

    # Notify if expense has no category
    if db_exp.category_id is None:
        notification = Notification(
            user_id=user_id,
            type="uncategorized_expense",
            title=f"⚠ Gasto sin categoría: {notification_excerpt(db_exp.description, limit=50)}",
            body=f"Monto: {format_money(db_exp.amount, db_exp.currency)} — Asigná una categoría para un mejor análisis.",
            data=json.dumps({"expense_id": db_exp.id, "description": db_exp.description}),
            read=False,
        )
        db.add(notification)
        db.commit()

    # Budget threshold check (non-blocking)
    if db_exp.category_id:
        from app.services.budget_helpers import check_budget_threshold_on_expense

        check_budget_threshold_on_expense(db, user_id, db_exp.category_id, db_exp.amount)

    EXPENSES_CREATED.inc()
    invalidate_expense_cache(user_id, db)
    return db_exp


def update_expense_record(
    db: Session, user_id: int, exp_id: int, expense: ExpenseUpdate
) -> Expense:
    db_exp = (
        db.query(Expense)
        .options(
            joinedload(Expense.card_rel),
            joinedload(Expense.category),
            joinedload(Expense.account_rel),
            selectinload(Expense.tags),
        )
        .filter(Expense.id == exp_id, Expense.user_id == user_id)
        .first()
    )
    if not db_exp:
        raise HTTPException(404, "Gasto no encontrado")

    data = expense.model_dump(exclude_unset=True)

    # Extract tag_ids (M2M, not a column on Expense)
    tag_ids = data.pop("tag_ids", None)

    if "date" in data:
        raw = str(data["date"]).strip()
        normalized = _normalize_date_str(raw)
        if re.match(r"^\d{4}-\d{2}-\d{2}$", normalized):
            data["date"] = date.fromisoformat(normalized)
        else:
            data["date"] = pd.to_datetime(normalized, dayfirst=True).date()

    # Apply column changes if any (skip for tag-only updates)
    if data:
        try:
            db_exp = update_expense_checked(
                db, user_id, db_exp, data, skip_48h_check=True, commit=False
            )
        except ExpenseEditError as e:
            raise HTTPException(400, str(e))

    # Filter out categoria ids (managed exclusively by sync_category_tag)
    if tag_ids is not None:
        non_categoria_ids = (
            db.query(Tag.id).filter(Tag.id.in_(tag_ids), Tag.group_name != "categoria").all()
        )
        non_categoria_ids = [r[0] for r in non_categoria_ids]

        # Delete non-categoria tags from this expense (preserves mirror)
        non_cat_tag_ids = (
            db.query(ExpenseTag.tag_id)
            .join(Tag, Tag.id == ExpenseTag.tag_id)
            .filter(ExpenseTag.expense_id == db_exp.id, Tag.group_name != "categoria")
            .all()
        )
        if non_cat_tag_ids:
            db.query(ExpenseTag).filter(
                ExpenseTag.expense_id == db_exp.id,
                ExpenseTag.tag_id.in_([r[0] for r in non_cat_tag_ids]),
            ).delete(synchronize_session=False)

        if non_categoria_ids:
            uid_list = scoped_user_ids_for(user_id, db)
            assign_tags(db_exp.id, non_categoria_ids, user_id, db, uid_list)

    # Sync mirror AFTER tag replacement so it's always preserved
    sync_category_tag(db, db_exp, db_exp.category_id)

    db.commit()
    db.refresh(db_exp)

    invalidate_expense_cache(user_id, db)
    return db_exp


def delete_expense_record(db: Session, user_id: int, exp_id: int) -> None:
    db_exp = db.query(Expense).filter(Expense.id == exp_id, Expense.user_id == user_id).first()
    if not db_exp:
        raise HTTPException(404, "Gasto no encontrado")
    delete_linked_scheduled_expenses(db, [cast(int, db_exp.id)])
    db.delete(db_exp)
    db.commit()
    invalidate_expense_cache(user_id, db)


def detect_installments(db: Session, user_id: int) -> dict:
    from app.services.import_utils import fix_missing_installments

    return fix_missing_installments(db, user_id)
