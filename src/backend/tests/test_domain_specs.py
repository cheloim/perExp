"""Execute the declarative domain specs as individual pytest cases."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path

import pytest

from tests.spec_support import Case, Spec, SpecError, load_spec, run_case

BACKEND_DIR = Path(__file__).resolve().parents[1]
SPEC_DIR = BACKEND_DIR / "specs" / "domain"


@dataclass(frozen=True)
class SpecEntry:
    path: Path
    spec: Spec | None
    error: str | None = None


def _collect_specs() -> list[SpecEntry]:
    entries: list[SpecEntry] = []
    if not SPEC_DIR.is_dir():
        return entries
    for path in sorted(SPEC_DIR.rglob("*.spec.yaml")):
        try:
            entries.append(SpecEntry(path=path, spec=load_spec(path)))
        except SpecError as exc:
            entries.append(SpecEntry(path=path, spec=None, error=str(exc)))
    return entries


def _case_params() -> list:
    params = []
    for entry in _collect_specs():
        if entry.spec is None:
            params.append(
                pytest.param(
                    entry,
                    None,
                    id=f"{entry.path.stem}::invalid-spec",
                )
            )
            continue
        attr = entry.spec.target.split(":", 1)[1]
        for case in entry.spec.cases:
            params.append(
                pytest.param(
                    entry,
                    case,
                    id=f"{entry.path.stem}::{attr}::{case.name}",
                )
            )
    return params


@pytest.mark.parametrize("entry,case", _case_params())
def test_domain_spec_case(entry: SpecEntry, case: Case | None) -> None:
    if entry.spec is None or case is None:
        pytest.fail(f"{entry.path}: invalid spec: {entry.error}")
    run_case(entry.spec, case)
