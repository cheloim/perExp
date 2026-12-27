"""Pure USD/ARS rate parsing and arithmetic (#508a/#508b)."""

from __future__ import annotations

__all__ = ["adr_implied_rate", "parse_bcra_payload", "parse_bna_payload"]


def parse_bna_payload(payload: dict, today: str) -> dict | None:
    """Parse dolarapi's official BNA payload, defaulting the date to ``today``."""
    rate = payload.get("venta") or payload.get("compra")
    if not rate:
        return None
    updated = str(payload.get("fechaActualizacion") or "")[:10]
    return {"rate": float(rate), "date": updated or today, "source": "BNA"}


def parse_bcra_payload(payload: dict) -> dict | None:
    """Parse BCRA's variable series payload using its latest result."""
    results = payload.get("results", [])
    if not results:
        return None
    latest = results[-1]
    return {"rate": float(latest["v"]), "date": str(latest["d"]), "source": "BCRA"}


def adr_implied_rate(bcba_price: float | None, adr_price: float | None, today: str) -> dict | None:
    """Compute an ADR-implied ARS/USD rate from one BCBA/ADR price pair."""
    if not bcba_price or not adr_price or adr_price <= 0:
        return None
    return {
        "rate": round(float(bcba_price) / float(adr_price), 2),
        "date": today,
        "source": "ADR-implied",
    }
