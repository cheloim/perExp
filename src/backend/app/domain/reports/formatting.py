"""Pure formatting helpers used by monthly report builders."""

from __future__ import annotations

__all__ = [
    "format_uva",
    "installment_progress",
    "loan_type_label",
    "scheduled_amount_ars",
    "suggested_reserve",
]

_LOAN_TYPE_LABELS = {
    "hipotecario": "Hipotecario",
    "prendario": "Prendario",
    "personal": "Personal",
}


def suggested_reserve(compare_3m: list[dict]) -> int | None:
    """Reserve suggestion from the 3-month average of discretionary spend."""
    tokens = ("ocio", "entretenimiento", "regalo", "salida", "turismo")
    candidates = [
        item
        for item in compare_3m
        if any(token in str(item.get("name", "")).lower() for token in tokens)
    ]
    if not candidates:
        return None
    average = max(float(item.get("average", 0)) for item in candidates)
    if average <= 0:
        return None
    return int(round(average * 1.15 / 10000.0) * 10000)


def format_uva(value: float) -> str:
    """Format a UVA amount with Argentine separators (no currency symbol)."""
    return f"{value:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " UVA"


def loan_type_label(loan_type: str) -> str:
    """Human label for a loan type, falling back to title case."""
    return _LOAN_TYPE_LABELS.get(loan_type, loan_type.title())


def installment_progress(number: int | None, total: int | None) -> str:
    """Render an installment position such as ``3/12`` or ``-`` when unknown."""
    if number and total:
        return f"{number}/{total}"
    return "-"


def scheduled_amount_ars(
    amount: float,
    currency: str | None = None,
    fallback_rate: float | None = None,
) -> float:
    """Convert a scheduled amount to ARS using the provided fallback rate."""
    if (currency or "ARS") == "ARS":
        return abs(float(amount))
    return abs(float(amount)) * float(fallback_rate) if fallback_rate else 0.0
