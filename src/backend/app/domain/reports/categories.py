"""Pure category-label resolution for monthly reports."""

from __future__ import annotations

__all__ = ["resolve_category_label"]

FALLBACK_CATEGORY_NAME = "Sin categoría"
FALLBACK_CATEGORY_COLOR = "#6b7280"


def resolve_category_label(category_id: int | None, categories_by_id: dict[int, dict]) -> dict:
    """Return ``{"name", "color"}`` for a category, guarding foreign parents.

    A parent owned by someone else is not this user's tree: the parent id is
    not trusted, and a foreign name must never reach the report through the
    label.
    """
    if not category_id or category_id not in categories_by_id:
        return {"name": FALLBACK_CATEGORY_NAME, "color": FALLBACK_CATEGORY_COLOR}
    category = categories_by_id[category_id]
    name = category["name"]
    color = category.get("color") or FALLBACK_CATEGORY_COLOR
    parent_id = category.get("parent_id")
    parent = categories_by_id.get(parent_id) if parent_id else None
    if parent is not None and parent.get("user_id") == category.get("user_id"):
        name = f"{parent['name']} > {category['name']}"
    return {"name": name, "color": color}
