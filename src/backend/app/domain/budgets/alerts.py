"""Pure alert-threshold rules for budgets and macro groups (#171)."""

from __future__ import annotations

import json
from collections.abc import Collection

__all__ = [
    "DEFAULT_ALERT_LEVELS",
    "highest_new_alert_level",
    "levels_crossed",
    "parse_levels",
]

DEFAULT_ALERT_LEVELS = [0.75, 0.90, 1.0]


def parse_levels(raw: str | None, fallback: float | None = None) -> list[float]:
    """Parse stored JSON levels, falling back to a single legacy threshold."""
    if raw:
        try:
            parsed = json.loads(raw)
            levels = sorted({float(v) for v in parsed if float(v) > 0})
            if levels:
                return levels
        except (ValueError, TypeError):
            pass
    if fallback and fallback > 0:
        return [float(fallback)]
    return list(DEFAULT_ALERT_LEVELS)


def levels_crossed(pct: float, levels: list[float]) -> list[float]:
    """Return all levels at or below the current percentage."""
    return [level for level in sorted(levels) if pct >= level]


def highest_new_alert_level(
    pct: float, levels: list[float], existing_levels: Collection[float]
) -> float | None:
    """The highest level crossed now that is above everything already notified.

    A single expense can jump from 70% to 146%. Sending 75%, 90% and 100% at
    once produces three identical-looking Telegram messages. The highest new
    level carries the news; lower ones are implicitly covered.
    """
    already_notified = max(existing_levels, default=0.0)
    new_levels = [level for level in levels_crossed(pct, levels) if level > already_notified]
    return max(new_levels) if new_levels else None
