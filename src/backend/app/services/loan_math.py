"""Compatibility shim: French-amortization math now lives in the domain layer."""

from __future__ import annotations

from app.domain.loans._decimal import (
    FOUR_PLACES,
    SIX_PLACES,
    TWO_PLACES,
    _dec,
    _float,
    _money,
    _rate,
    _uva_value,
)
from app.domain.loans.amortization import amortization_rows, french_payment, monthly_rate

__all__ = [
    "FOUR_PLACES",
    "SIX_PLACES",
    "TWO_PLACES",
    "_dec",
    "_float",
    "_money",
    "_rate",
    "_uva_value",
    "amortization_rows",
    "french_payment",
    "monthly_rate",
]
