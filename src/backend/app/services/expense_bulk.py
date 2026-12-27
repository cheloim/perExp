"""Bulk expense mutations (delete, update, category and tag assignment)."""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import Category, Expense, ExpenseTag
from app.services.access import scoped_user_ids_for
from app.services.expense_helpers import (
    delete_linked_scheduled_expenses,
    invalidate_expense_cache,
)
from app.services.tag_sync import assign_tags_validated, remove_tags_by_group, sync_category_tag


def bulk_delete_expenses(db: Session, user_id: int, payload: dict) -> dict:
    ids: list = payload.get("ids", [])
    if not ids:
        return {"deleted": 0}
    owned_ids = [
        row[0]
        for row in db.query(Expense.id)
        .filter(Expense.id.in_(ids), Expense.user_id == user_id)
        .all()
    ]
    delete_linked_scheduled_expenses(db, owned_ids)
    deleted = (
        db.query(Expense)
        .filter(Expense.id.in_(owned_ids), Expense.user_id == user_id)
        .delete(synchronize_session=False)
    )
    db.commit()
    invalidate_expense_cache(user_id, db)
    return {"deleted": deleted}


def delete_all_expenses(db: Session, user_id: int, payload: dict) -> dict:
    if payload.get("confirm") != "DELETE_ALL":
        raise HTTPException(400, detail='Send {"confirm": "DELETE_ALL"} to proceed')
    count = db.query(Expense).filter(Expense.user_id == user_id).count()
    from app.models import ScheduledExpense

    db.query(ScheduledExpense).filter(
        ScheduledExpense.user_id == user_id,
        ScheduledExpense.expense_id.isnot(None),
    ).delete(synchronize_session=False)
    db.query(Expense).filter(Expense.user_id == user_id).delete()
    db.commit()
    invalidate_expense_cache(user_id, db)
    return {"deleted": count}


def bulk_update_expenses(db: Session, user_id: int, payload: dict) -> dict:
    ids: list = payload.get("ids", [])
    if not ids:
        return {"updated": 0}

    update_data = {}
    for field in ["category_id", "card_id", "account_id"]:
        if field in payload:
            # Allow None for card_id/account_id (clearing) — Issue 199
            update_data[field] = payload[field]

    if not update_data:
        return {"updated": 0}

    updated = (
        db.query(Expense)
        .filter(Expense.id.in_(ids), Expense.user_id == user_id)
        .update(update_data, synchronize_session=False)
    )
    db.commit()

    if "category_id" in update_data:
        affected = db.query(Expense).filter(Expense.id.in_(ids), Expense.user_id == user_id).all()
        for e in affected:
            sync_category_tag(db, e, e.category_id)

    invalidate_expense_cache(user_id, db)
    return {"updated": updated}


def bulk_update_category(db: Session, user_id: int, payload: dict) -> dict:
    ids: list = payload.get("ids", [])
    category_id = payload.get("category_id")
    if not ids:
        return {"updated": 0}

    # Validate category belongs to this user (or is null)
    if category_id is not None:
        cat = (
            db.query(Category)
            .filter(
                Category.id == category_id,
                Category.user_id == user_id,
            )
            .first()
        )
        if not cat:
            raise HTTPException(404, "Categoría no encontrada")

    updated = (
        db.query(Expense)
        .filter(Expense.id.in_(ids), Expense.user_id == user_id)
        .update({"category_id": category_id}, synchronize_session=False)
    )
    db.commit()

    affected = db.query(Expense).filter(Expense.id.in_(ids), Expense.user_id == user_id).all()
    for e in affected:
        sync_category_tag(db, e, e.category_id)

    invalidate_expense_cache(user_id, db)
    return {"updated": updated}


def bulk_update_tags(db: Session, user_id: int, payload: dict) -> dict:
    ids: list = payload.get("ids", [])
    tag_ids: list[int] = payload.get("tag_ids", [])
    mode: str = payload.get("mode", "replace")
    if not ids:
        return {"updated": 0}

    uid_list = scoped_user_ids_for(user_id, db)

    expense_ids = [
        r[0]
        for r in db.query(Expense.id).filter(Expense.id.in_(ids), Expense.user_id == user_id).all()
    ]

    if mode == "replace":
        for eid in expense_ids:
            for gn in ("cuenta", "otros"):
                remove_tags_by_group(db, eid, gn)
        if tag_ids:
            for eid in expense_ids:
                assign_tags_validated(db, eid, tag_ids, user_id, uid_list)
    elif mode == "add":
        for eid in expense_ids:
            assign_tags_validated(db, eid, tag_ids, user_id, uid_list)
    elif mode == "remove" and tag_ids:
        db.query(ExpenseTag).filter(
            ExpenseTag.expense_id.in_(expense_ids), ExpenseTag.tag_id.in_(tag_ids)
        ).delete(synchronize_session=False)

    db.commit()
    invalidate_expense_cache(user_id, db)
    return {"updated": len(expense_ids)}


__all__ = [
    "bulk_delete_expenses",
    "bulk_update_category",
    "bulk_update_expenses",
    "bulk_update_tags",
    "delete_all_expenses",
]
