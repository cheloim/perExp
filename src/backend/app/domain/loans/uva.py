"""Pure BCRA UVA payload parsing."""

from __future__ import annotations

from datetime import date
from decimal import Decimal

from app.domain.loans._decimal import _uva_value

__all__ = ["parse_bcra_uva"]


def parse_bcra_uva(payload: dict) -> dict | None:
    """Read the latest UVA value from the BCRA v4 (or legacy v3) response.

    The value is serialized with six decimals as a string so the result is
    JSON-friendly; the service converts it back to ``Decimal`` at its boundary.
    """
    candidates: list[tuple[date, Decimal]] = []
    for item in payload.get("results") or []:
        rows = item.get("detalle") if isinstance(item, dict) else None
        if not rows:
            rows = [item] if isinstance(item, dict) else []
        for row in rows:
            if not isinstance(row, dict):
                continue
            raw_date = row.get("fecha")
            raw_value = row.get("valor")
            if raw_date is None or raw_value is None:
                continue
            try:
                parsed_date = date.fromisoformat(str(raw_date)[:10])
                parsed_value = _uva_value(raw_value)
            except (TypeError, ValueError):
                continue
            if parsed_value > 0:
                candidates.append((parsed_date, parsed_value))
    if not candidates:
        return None
    latest_date, latest_value = max(candidates, key=lambda row: row[0])
    return {"date": latest_date, "value": str(latest_value), "source": "BCRA"}
