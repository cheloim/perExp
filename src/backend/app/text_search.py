"""Pure search tokenization, HMAC blind index and matching helpers.

Lives outside ``app.services`` so models can populate the blind index in
SQLAlchemy event listeners without importing the service layer. The service
modules re-export these symbols for existing callers.
"""

import hashlib
import hmac
import os
import unicodedata


def compute_hmac(value: str) -> str:
    """Compute HMAC-SHA256 for lookup columns.

    Uses ENCRYPTION_KEY if set, falls back to SECRET_KEY.
    """
    if not value:
        return value
    secret = os.getenv("ENCRYPTION_KEY", "") or os.getenv("SECRET_KEY", "")
    return hmac.new(secret.encode(), value.encode(), hashlib.sha256).hexdigest()


def tokenize_description(text: str) -> str:
    """Tokenize description for search.

    Converts 'Farmacía $1500 medicamentos' → 'farmacia 1500 medicamentos'

    - Lowercase
    - Remove accents (NFD decomposition)
    - Keep only alphanumeric + spaces
    - Collapse multiple spaces
    """
    if not text:
        return text
    text = text.lower()
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = "".join(c if c.isalnum() or c.isspace() else " " for c in text)
    return " ".join(text.split())


def _grams(text: str) -> set[str]:
    """Return the 2- and 3-grams of every word in ``text``."""
    grams: set[str] = set()
    for word in tokenize_description(text or "").split():
        for size in (2, 3):
            for start in range(len(word) - size + 1):
                grams.add(word[start : start + size])
    return grams


def build_search_grams(*fields: str | None) -> str:
    """Blind index for the searchable text fields.

    Each gram is HMACed with the encryption key, so the column never stores
    plaintext. Empty text yields an empty string (not NULL) to distinguish
    "indexed and empty" from "pending backfill".
    """
    grams: set[str] = set()
    for field in fields:
        grams.update(_grams(field or ""))
    return " ".join(sorted(compute_hmac(gram) for gram in grams))


def build_query_grams(search: str) -> list[str]:
    """HMACs of every gram in the query, ready for the GIN index."""
    return [compute_hmac(gram) for gram in sorted(_grams(search))]


def expense_matches(
    search: str,
    description: str | None = None,
    notes: str | None = None,
    category_name: str | None = None,
) -> bool:
    """Return True when `search` occurs in any of the expense's text fields.

    An empty or whitespace-only search matches every expense.
    """
    needle = tokenize_description(search or "")
    if not needle:
        return True
    return any(
        needle in tokenize_description(part or "") for part in (description, notes, category_name)
    )
