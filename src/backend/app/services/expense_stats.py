"""Statistics, breakdowns and trends for the expenses API.

All queries share :func:`app.services.expense_filters.apply_expense_filters`
so the cards and charts agree with the expense table. The router maps these
plain dicts/rows to its Pydantic response models.
"""

from __future__ import annotations

from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models import Category, Expense, User
from app.services.access import scoped_user_ids_for
from app.services.aggregation import ars_amount_expression, spending_condition
from app.services.date_utils import add_months
from app.services.expense_filters import apply_expense_filters


def expense_stats(
    db: Session,
    user_id: int,
    *,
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
) -> dict:
    uid_list = scoped_user_ids_for(user_id, db)
    filters = dict(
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
    converted = ars_amount_expression(db, uid_list)
    q = db.query(
        func.coalesce(func.sum(converted), 0.0),
        func.count(Expense.id),
    ).filter(Expense.user_id.in_(uid_list), Expense.amount > 0, spending_condition())
    q = apply_expense_filters(q, uid_list=uid_list, db=db, **filters)
    total, count = q.one()

    # Separate query for last_used (only from card-based expenses)
    last_used_q = db.query(func.max(Expense.date)).filter(
        Expense.user_id.in_(uid_list),
        Expense.amount > 0,
        spending_condition(),
        Expense.card_id.isnot(None),
    )
    last_used_q = apply_expense_filters(last_used_q, uid_list=uid_list, db=db, **filters)
    last_used = last_used_q.scalar()
    return {
        "total": float(total),
        "count": count,
        "avg": float(total) / count if count > 0 else 0.0,
        "last_used": last_used.isoformat() if last_used else None,
    }


def expenses_by_category(
    db: Session,
    user_id: int,
    *,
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
) -> list[dict]:
    uid_list = scoped_user_ids_for(user_id, db)
    cat_map = {c.id: c for c in db.query(Category).filter(Category.user_id.in_(uid_list)).all()}

    converted = ars_amount_expression(db, uid_list)
    q = (
        db.query(
            Expense.category_id,
            func.coalesce(func.sum(converted), 0.0),
            func.count(Expense.id),
        )
        .filter(Expense.user_id.in_(uid_list), Expense.amount > 0, spending_condition())
        .group_by(Expense.category_id)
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

    rows = q.all()
    result = []
    for cat_id, total, count in rows:
        cat = cat_map.get(cat_id) if cat_id else None
        result.append(
            {
                "category_id": cat_id,
                "category_name": cat.name if cat else "Sin categoría",
                "category_color": cat.color if cat else "#94a3b8",
                "total": float(total),
                "count": count,
            }
        )
    return sorted(result, key=lambda x: x["total"], reverse=True)


def _first_name(full_name: str) -> str:
    """Extract first name from full_name. 'Perez, Juan' -> 'Juan', 'Juan Perez' -> 'Juan'"""
    if not full_name:
        return ""
    if "," in full_name:
        parts = full_name.split(",")
        return parts[1].strip().split()[0] if len(parts) > 1 and parts[1].strip() else ""
    return full_name.strip().split()[0] if full_name.strip() else ""


def expenses_by_person(
    db: Session,
    user_id: int,
    *,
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
) -> list[dict]:
    uid_list = scoped_user_ids_for(user_id, db)

    converted = ars_amount_expression(db, uid_list)
    q = (
        db.query(
            User.id,
            User.full_name,
            func.coalesce(func.sum(converted), 0.0),
            func.count(Expense.id),
        )
        .join(User, Expense.user_id == User.id)
        .filter(Expense.user_id.in_(uid_list), Expense.amount > 0, spending_condition())
        .group_by(User.id, User.full_name)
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

    rows = q.all()
    return [
        {
            "person": _first_name(full_name),
            "total": float(total),
            "count": count,
        }
        for _user_id, full_name, total, count in rows
        if total > 0
    ]


def expenses_trend(db: Session, user_id: int, months: int = 6) -> list[dict]:
    uid_list = scoped_user_ids_for(user_id, db)
    today = date.today()
    start_date = add_months(today, -months + 1).replace(day=1)

    converted = ars_amount_expression(db, uid_list)
    rows = (
        db.query(
            func.to_char(Expense.date, "YYYY-MM"),
            func.coalesce(func.sum(converted), 0.0),
            func.count(Expense.id),
        )
        .filter(
            Expense.user_id.in_(uid_list),
            Expense.amount > 0,
            spending_condition(),
            Expense.date >= start_date,
        )
        .group_by(func.to_char(Expense.date, "YYYY-MM"))
        .order_by(func.to_char(Expense.date, "YYYY-MM"))
        .all()
    )

    return [
        {"month": month_key, "total": float(total), "count": count}
        for month_key, total, count in rows
    ]
