"""Data model for declarative domain specs."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any


class SpecError(ValueError):
    """A declarative spec is invalid, or its target cannot be resolved."""


@dataclass(frozen=True)
class Case:
    name: str
    args: tuple[Any, ...]
    kwargs: dict[str, Any]
    expect: Any = None
    raises: str | None = None


@dataclass(frozen=True)
class Spec:
    path: Path
    version: int
    target: str
    kind: str
    cases: tuple[Case, ...]
    invariants: tuple[str, ...] = ()
