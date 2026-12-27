"""Pure serialization/deserialization of contractual schedule payloads."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any

from app.domain.loans._decimal import _dec, _money

__all__ = [
    "build_payload",
    "payload_as_of",
    "payload_next_due",
    "payload_rows",
    "payload_term_total",
]


def _iso_day(value: date | str) -> str:
    return value.isoformat() if isinstance(value, date) else str(value)


def build_payload(
    *,
    as_of: date,
    balance: Decimal | int | float | str,
    tna: Decimal | int | float | str,
    term_total: int,
    paid_installments: int,
    next_due_date: date,
    unit: str,
    rows: list[dict[str, Any]],
) -> dict:
    """Serialize a contractual schedule with string decimals for JSON safety."""
    serialized = []
    for item in sorted(rows, key=lambda row: int(row["number"])):
        serialized.append(
            {
                "number": int(item["number"]),
                "due_date": _iso_day(item["due_date"]),
                "amount": str(_money(item["amount"])),
                "capital": str(_money(item["capital"])),
                "interest": str(_money(item["interest"])),
                "balance": str(_money(item["balance"])),
            }
        )
    return {
        "as_of": _iso_day(as_of),
        "balance": str(_money(balance)),
        "tna": str(tna),
        "term_total": int(term_total),
        "paid_installments": int(paid_installments),
        "next_due_date": _iso_day(next_due_date),
        "unit": unit,
        "installments": serialized,
    }


def payload_as_of(payload: dict) -> date:
    return date.fromisoformat(str(payload["as_of"]))


def payload_next_due(payload: dict) -> date:
    return date.fromisoformat(str(payload["next_due_date"]))


def payload_rows(payload: dict) -> list[dict]:
    rows = []
    for item in payload.get("installments") or []:
        rows.append(
            {
                "number": int(item["number"]),
                "due_date": date.fromisoformat(str(item["due_date"])),
                "amount": _dec(item["amount"]),
                "capital": _dec(item["capital"]),
                "interest": _dec(item["interest"]),
                "balance": _dec(item["balance"]),
            }
        )
    return rows


def payload_term_total(payload: dict | None, fallback: int) -> int:
    if payload is None:
        return fallback
    try:
        return int(payload.get("term_total", fallback))
    except (TypeError, ValueError):
        return fallback
