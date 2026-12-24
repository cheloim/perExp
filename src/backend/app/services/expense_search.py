"""Pure text matching and the blind index for encrypted expense fields.

Expense.description, Expense.notes and Category.name are EncryptedType
columns, so SQL LIKE cannot be used. ``build_search_grams`` stores HMACs of
the 2- and 3-grams in ``Expense.search_grams``; the GIN index narrows the
candidates and only those rows are decrypted and verified with
``expense_matches``. Both sides of the comparison go through
tokenize_description(), so matching is case- and accent-insensitive.
"""

from app.text_search import (  # noqa: F401 — re-exported for existing callers
    build_query_grams,
    build_search_grams,
    expense_matches,
)
