"""Validated catalog of reusable spec invariants."""

from __future__ import annotations

import copy
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .models import Case


@dataclass(frozen=True)
class Invariant:
    name: str
    description: str
    check: Callable[[Callable[..., Any], Case, str], None]


def _capture(target: Callable[..., Any], case: Case) -> tuple[bool, Any]:
    try:
        return True, target(*copy.deepcopy(case.args), **copy.deepcopy(case.kwargs))
    except Exception as exc:  # noqa: BLE001 — invariant compares outcomes
        return False, (type(exc), str(exc))


def _check_deterministic(target: Callable[..., Any], case: Case, label: str) -> None:
    first = _capture(target, case)
    second = _capture(target, case)
    if first != second:
        raise AssertionError(
            f"{label}: deterministic invariant failed: "
            f"two calls produced different outcomes ({first!r} vs {second!r})"
        )


INVARIANTS: dict[str, Invariant] = {
    "deterministic": Invariant(
        name="deterministic",
        description=(
            "Calling the target twice with the same inputs returns equal values, "
            "or raises the same exception type and message."
        ),
        check=_check_deterministic,
    )
}
