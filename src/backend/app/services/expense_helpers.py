"""Shared helpers for expense write paths (tags, cache, installments)."""

from __future__ import annotations

from datetime import datetime

from sqlalchemy.orm import Session

from app.models import Tag
from app.services.access import scoped_user_ids_for
from app.services.categorization import _normalize_merchant_key
from app.services.tag_sync import assign_tags_validated


def assign_tags(
    expense_id: int,
    tag_ids: list[int],
    user_id: int,
    db: Session,
    uid_list: list[int] | None = None,
) -> None:
    assign_tags_validated(db, expense_id, tag_ids, user_id, uid_list)


def invalidate_expense_cache(user_id: int, db: Session) -> None:
    """Best-effort cache invalidation after expense/card/tag writes."""
    try:
        from app.services.cache import del_prefix, group_hash, invalidate_group

        gh = group_hash(scoped_user_ids_for(user_id, db))
        invalidate_group(gh)
        del_prefix(f"v1:uncat:{user_id}")
        del_prefix(f"v1:aitrends:{user_id}")
    except Exception:
        pass


def delete_linked_scheduled_expenses(db: Session, expense_ids: list[int]) -> None:
    """Remove pending installments that belong to deleted template expenses."""
    if not expense_ids:
        return
    from app.models import ScheduledExpense

    db.query(ScheduledExpense).filter(ScheduledExpense.expense_id.in_(expense_ids)).delete(
        synchronize_session=False
    )


def derive_account_from_tags(tags: list[Tag]) -> tuple[int | None, int | None]:
    """Derive card_id/account_id from tags with linked card/account. First match wins."""
    card_id = None
    account_id = None
    for t in tags:
        if t.card_id and not card_id:
            card_id = t.card_id
        if t.account_id and not account_id:
            account_id = t.account_id
    return card_id, account_id


def track_merchant_preference(
    user_id: int, description: str, category_id: int, db: Session
) -> None:
    """Track or update merchant preference for user."""
    from app.models import MerchantPreference

    merchant_key = _normalize_merchant_key(description)
    if not merchant_key:
        return

    pref = (
        db.query(MerchantPreference)
        .filter(
            MerchantPreference.user_id == user_id,
            MerchantPreference.merchant_key == merchant_key,
        )
        .first()
    )

    if pref:
        pref.category_id = category_id
        pref.usage_count += 1
        pref.confidence = min(1.0, pref.confidence + 0.1)
        pref.last_used_at = datetime.utcnow()
    else:
        pref = MerchantPreference(
            user_id=user_id,
            merchant_key=merchant_key,
            category_id=category_id,
            confidence=1.0,
            usage_count=1,
        )
        db.add(pref)
