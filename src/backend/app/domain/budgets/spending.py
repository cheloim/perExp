"""Pure spending aggregation and currency conversion rules (#508/#509).

An expense is a positive amount with ``is_income == False``; income is counted
separately. A total is never a mix of nominal ARS and USD. Callers get one
bucket per currency in the original currency, an ARS total using each row's
``fx_rate`` snapshot, the single rate used (or ``"mixed"`` when rows carry
different snapshots), and the count of non-ARS rows without a usable rate.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import date
from typing import Any

__all__ = [
    "SpendingBreakdown",
    "converted_spending_from_rows",
    "spending_breakdown_from_rows",
]

Row = tuple[Any, ...]


@dataclass(frozen=True, eq=False)
class SpendingBreakdown:
    totals: dict[str, float]
    converted_total: float
    rate: float | None
    rate_date: date | None
    rate_source: str | None
    missing_fx: int
    fallback_used: bool

    def _as_dict(self) -> dict[str, Any]:
        return {
            "totals": self.totals,
            "converted_total": self.converted_total,
            "rate": self.rate,
            "rate_date": self.rate_date,
            "rate_source": self.rate_source,
            "missing_fx": self.missing_fx,
            "fallback_used": self.fallback_used,
        }

    def __eq__(self, other: object) -> bool:
        if isinstance(other, SpendingBreakdown):
            return self._as_dict() == other._as_dict()
        if isinstance(other, Mapping):
            return self._as_dict() == dict(other)
        return NotImplemented


def _as_date(value: object) -> date | None:
    if isinstance(value, date):
        return value
    if value:
        try:
            return date.fromisoformat(str(value)[:10])
        except ValueError:
            return None
    return None


def spending_breakdown_from_rows(
    rows: Iterable[Row], fallback: dict | None = None
) -> SpendingBreakdown:
    """Build the per-currency buckets and the converted ARS total.

    ``rows`` are ``(amount, currency, fx_rate, fx_rate_date, fx_rate_source)``.
    Non-ARS rows use their historical snapshot; only when it is missing do we
    fall back to the caller-provided rate. A missing rate is counted, never
    silently treated as ARS.
    """
    totals: dict[str, float] = {}
    converted = 0.0
    rates: set[tuple[float, str | None, str | None]] = set()
    missing = 0
    used_fallback = False

    for amount, currency, fx_rate, fx_date, fx_source in rows:
        currency = currency or "ARS"
        totals[currency] = totals.get(currency, 0.0) + float(amount)
        if currency == "ARS":
            converted += float(amount)
            continue

        rate = fx_rate
        rate_date = _as_date(fx_date)
        rate_source = fx_source
        if rate is None and fallback and fallback.get("rate"):
            rate = float(fallback["rate"])
            rate_date = _as_date(fallback.get("date"))
            rate_source = str(fallback.get("source") or "BNA")
            used_fallback = True
        if rate is None:
            missing += 1
            continue

        converted += float(amount) * float(rate)
        rates.add(
            (
                round(float(rate), 6),
                rate_date.isoformat() if rate_date else None,
                rate_source,
            )
        )

    if len(rates) == 1:
        only = next(iter(rates))
        selected_rate: float | None = only[0]
        selected_date = _as_date(only[1])
        selected_source: str | None = only[2]
    elif len(rates) > 1:
        selected_rate = None
        selected_date = None
        selected_source = "mixed"
    else:
        selected_rate = None
        selected_date = None
        selected_source = None

    return SpendingBreakdown(
        totals=totals,
        converted_total=round(converted, 2),
        rate=selected_rate,
        rate_date=selected_date,
        rate_source=selected_source,
        missing_fx=missing,
        fallback_used=used_fallback,
    )


def converted_spending_from_rows(
    rows: Iterable[Row], target: str = "ARS", fallback: dict | None = None
) -> float:
    """Convert budget rows to the budget's currency, never summing nominally.

    USD totals use one current rate for ARS rows; ARS totals use each row's FX
    snapshot and only fall back to the provided rate when the snapshot is
    missing. Both branches compare absolute amounts.
    """
    if target == "USD":
        rate = float(fallback["rate"]) if fallback and fallback.get("rate") else None
        total = 0.0
        for amount, currency, _fx_rate, _fx_date, _fx_source in rows:
            currency = currency or "ARS"
            if currency == "USD":
                total += abs(float(amount))
            elif currency == "ARS" and rate:
                total += abs(float(amount)) / rate
        return round(total, 2)

    return spending_breakdown_from_rows(
        (
            (abs(float(amount)), currency, fx_rate, fx_date, fx_source)
            for amount, currency, fx_rate, fx_date, fx_source in rows
        ),
        fallback=fallback,
    ).converted_total
