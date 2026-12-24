"""Canonical tenant scoping and ownership checks (#524).

This module is the single source of truth for tenant scoping: the
authenticated user plus the *accepted* members of the user's *accepted* group,
falling back to ``[user_id]`` when the user has no accepted group. All routers,
services and tasks must use ``scoped_user_ids_for`` / ``scoped_user_ids``.
"""

from __future__ import annotations

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models import GroupMember, User
from app.services.group_helpers import get_user_group


def scoped_user_ids_for(user_id: int, db: Session) -> list[int]:
    """The user plus the accepted members of their accepted group."""
    membership = get_user_group(user_id, db)
    if not membership:
        return [user_id]

    rows = (
        db.query(GroupMember.user_id)
        .filter(
            GroupMember.group_id == membership.group_id,
            GroupMember.status == "accepted",
        )
        .all()
    )
    ids = {int(row.user_id) for row in rows}
    ids.add(int(user_id))
    return sorted(ids)


def scoped_user_ids(user: User, db: Session) -> list[int]:
    return scoped_user_ids_for(user.id, db)


def assert_owned(
    db: Session,
    model,
    object_id: int,
    user_id: int,
    *,
    field: str = "user_id",
):
    """Return the row owned by ``user_id`` or raise 404 (never 403)."""
    obj = db.query(model).filter(model.id == object_id, getattr(model, field) == user_id).first()
    if obj is None:
        raise HTTPException(status_code=404, detail="No encontrado")
    return obj
