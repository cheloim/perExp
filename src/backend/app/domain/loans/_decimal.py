"""Decimal rounding helpers shared by the pure loan domain modules."""

from __future__ import annotations

from decimal import ROUND_HALF_UP, Decimal

TWO_PLACES = Decimal("0.01")
FOUR_PLACES = Decimal("0.0001")
SIX_PLACES = Decimal("0.000001")


def _dec(value: Decimal | int | float | str) -> Decimal:
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def _money(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(TWO_PLACES, rounding=ROUND_HALF_UP)


def _rate(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(FOUR_PLACES, rounding=ROUND_HALF_UP)


def _uva_value(value: Decimal | int | float | str) -> Decimal:
    return _dec(value).quantize(SIX_PLACES, rounding=ROUND_HALF_UP)


def _float(value: Decimal | int | float | None) -> float | None:
    return None if value is None else float(value)
