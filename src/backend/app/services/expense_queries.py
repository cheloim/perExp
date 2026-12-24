"""Read-side queries for the expenses API.

Listing/filtering lives in :mod:`app.services.expense_filters`; this module
adds ordering/pagination, cached option lists, duplicate detection and the
auxiliary uncategorized count. The router stays a thin HTTP layer.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Literal

from sqlalchemy import desc, func
from sqlalchemy.orm import Session, joinedload, selectinload

from app.models import Card, Category, Expense, Notification
from app.services.access import scoped_user_ids_for
from app.services.encryption import compute_hmac
from app.services.expense_filters import apply_expense_filters


def list_expenses(
    db: Session,
    user_id: int,
    *,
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
) -> list[Expense]:
    uid_list = scoped_user_ids_for(user_id, db)
    q = (
        db.query(Expense)
        .options(
            joinedload(Expense.card_rel),
            joinedload(Expense.category),
            joinedload(Expense.account_rel),
            selectinload(Expense.tags),
        )
        .filter(Expense.user_id.in_(uid_list))
    )
    q = apply_expense_filters(
        q,
        uid_list=uid_list,
        db=db,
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
    # Category.name is plaintext, so it can be ordered in SQL like date/amount.
    # Description is encrypted and is intentionally not offered as a sort.
    if sort == "category":
        q = q.outerjoin(Category, Expense.category_id == Category.id)
        order_column = Category.name
        order_clause = (
            order_column.asc().nulls_last()
            if direction == "asc"
            else order_column.desc().nulls_last()
        )
    else:
        order_column = Expense.amount if sort == "amount" else Expense.date
        order_clause = order_column.asc() if direction == "asc" else order_column.desc()
    # The id tie-breaker keeps offset/limit stable when many rows share a date,
    # amount or category, so "Ver más" cannot repeat or skip a row.
    return q.order_by(order_clause, desc(Expense.id)).offset(skip).limit(limit).all()


def uncategorized_count(db: Session, user_id: int) -> dict:
    """Count uncategorized expenses and create a notification if any exist."""
    import json

    from app.services.cache import get_json, set_json

    uid_list = scoped_user_ids_for(user_id, db)
    cache_key = f"v1:uncat:{user_id}"
    cached = get_json(cache_key)
    if cached is not None:
        return cached

    count = (
        db.query(func.count(Expense.id))
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.category_id.is_(None),
        )
        .scalar()
    )

    # Create notification if there are uncategorized expenses and no existing unread one
    if count > 0:
        existing = (
            db.query(Notification)
            .filter(
                Notification.user_id == user_id,
                Notification.type == "uncategorized_expenses",
                Notification.read == False,  # noqa: E712
            )
            .first()
        )

        if not existing:
            notification = Notification(
                user_id=user_id,
                type="uncategorized_expenses",
                title=f"⚠ {count} gasto{'s' if count != 1 else ''} sin categorí{'as' if count != 1 else 'a'}",
                body="Asigná categorías para un mejor análisis de tus gastos.",
                data=json.dumps({"count": count}),
                read=False,
            )
            db.add(notification)
            db.commit()

    result = {"count": count}
    set_json(cache_key, result, ttl=30)
    return result


def distinct_filter_values(db: Session, user_id: int) -> dict:
    """Return sorted unique banks, persons and card names for filter dropdowns."""
    from app.services.cache import get_json, group_hash, set_json

    uid_list = scoped_user_ids_for(user_id, db)
    gh = group_hash(uid_list)
    key = f"v1:cards:{gh}:distinct"
    cached = get_json(key)
    if cached is not None:
        return cached

    cards = db.query(Card).filter(Card.user_id.in_(uid_list)).all()

    banks = sorted({c.bank for c in cards if c.bank})
    persons = sorted({c.holder for c in cards if c.holder})
    card_names = sorted({c.card_name for c in cards if c.card_name})

    result = {
        "banks": banks,
        "persons": persons,
        "cards": card_names,
    }
    set_json(key, result, ttl=600)
    return result


def card_options(db: Session, user_id: int) -> dict:
    """Return card options grouped by person and bank, deduplicating holders."""
    from app.services.cache import get_json, group_hash, set_json

    uid_list = scoped_user_ids_for(user_id, db)
    gh = group_hash(uid_list)
    key = f"v1:cards:{gh}:options"
    cached = get_json(key)
    if cached is not None:
        return cached
    cards = db.query(Card).filter(Card.user_id.in_(uid_list)).all()

    if not cards:
        return {"persons": [], "by_person": {}}

    def _sig_tokens(name: str) -> set:
        return {
            re.sub(r"[^A-Z]", "", t)
            for t in name.upper().split()
            if len(re.sub(r"[^A-Z]", "", t)) >= 5
        }

    unique_holders = list({c.holder for c in cards if c.holder})
    if not unique_holders:
        return {"persons": [], "by_person": {}}

    parent = {h: h for h in unique_holders}

    def find(k: str) -> str:
        while parent[k] != k:
            parent[k] = parent[parent[k]]
            k = parent[k]
        return k

    htok = {h: _sig_tokens(h) for h in unique_holders}
    for i, h1 in enumerate(unique_holders):
        for h2 in unique_holders[i + 1 :]:
            if htok[h1] & htok[h2]:
                r1, r2 = find(h1), find(h2)
                if r1 != r2:
                    parent[r2] = r1

    cluster_cnt: dict[str, dict[str, int]] = {}
    for c in cards:
        if not c.holder:
            continue
        root = find(c.holder)
        d = cluster_cnt.setdefault(root, {})
        d[c.holder] = d.get(c.holder, 0) + 1

    root_canonical: dict[str, str] = {
        root: max(cnts, key=cnts.get) for root, cnts in cluster_cnt.items()
    }

    structure: dict[str, dict[str, set]] = {}
    for c in cards:
        if not c.holder:
            continue
        canon = root_canonical[find(c.holder)]
        structure.setdefault(canon, {}).setdefault(c.bank or "", set()).add(c.card_name)

    by_person = {
        person: {bank: sorted(card_names) for bank, card_names in sorted(banks.items())}
        for person, banks in structure.items()
    }

    result = {"persons": sorted(by_person), "by_person": by_person}
    set_json(key, result, ttl=600)
    return result


def check_duplicate(
    db: Session,
    user_id: int,
    exp_date: date,
    amount: float,
    description: str,
    transaction_id: str | None = None,
) -> dict:
    """Check whether an expense with the same transaction id or fields exists."""
    base = db.query(Expense).filter(Expense.user_id == user_id)
    dupe = None
    if transaction_id:
        dupe = base.filter(Expense.transaction_id == transaction_id).first()
    else:
        dupe = base.filter(
            Expense.date == exp_date,
            Expense.amount == amount,
            Expense.description_hmac == compute_hmac(description),
        ).first()
    if dupe:
        return {
            "duplicate": True,
            "existing_id": dupe.id,
            "existing_date": dupe.date.isoformat(),
            "existing_description": dupe.description,
            "existing_amount": dupe.amount,
        }
    return {"duplicate": False}
