"""Load and validate declarative domain specs from YAML files."""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import yaml

from .invariants import INVARIANTS
from .models import Case, Spec, SpecError

_TARGET_RE = re.compile(r"^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*:[A-Za-z_]\w*$")
_DOTTED_NAME_RE = re.compile(r"^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$")
_TOP_LEVEL_KEYS = {"version", "target", "kind", "cases", "invariants"}
_CASE_KEYS = {"name", "args", "kwargs", "expect", "raises"}


def load_spec(path: Path) -> Spec:
    """Read ``path`` and return a validated :class:`Spec`."""
    path = Path(path)
    try:
        text = path.read_text(encoding="utf-8")
    except OSError as exc:
        raise SpecError(f"{path}: cannot read spec: {exc}") from exc
    try:
        data = yaml.safe_load(text)
    except yaml.YAMLError as exc:
        raise SpecError(f"{path}: invalid YAML: {exc}") from exc
    return parse_spec(data, path)


def parse_spec(data: Any, path: Path) -> Spec:
    """Validate already-parsed YAML data against the domain spec schema."""
    if not isinstance(data, dict):
        raise SpecError(f"{path}: spec must be a YAML mapping")

    unknown = sorted(set(data) - _TOP_LEVEL_KEYS)
    if unknown:
        raise SpecError(f"{path}: unknown top-level field(s): {', '.join(unknown)}")

    for required in ("version", "target", "kind", "cases"):
        if required not in data:
            raise SpecError(f"{path}: missing required field {required!r}")

    version = data["version"]
    if isinstance(version, bool) or version != 1:
        raise SpecError(f"{path}: unsupported spec version {version!r}; expected 1")

    target = data["target"]
    if not isinstance(target, str) or not _TARGET_RE.match(target):
        raise SpecError(f"{path}: target must look like 'module:function', got {target!r}")

    kind = data["kind"]
    if kind != "function":
        raise SpecError(f"{path}: unsupported kind {kind!r}; expected 'function'")

    raw_cases = data["cases"]
    if not isinstance(raw_cases, list) or not raw_cases:
        raise SpecError(f"{path}: cases must be a non-empty list")

    seen: set[str] = set()
    cases = tuple(
        _parse_case(raw_case, index, path, seen) for index, raw_case in enumerate(raw_cases)
    )

    invariants = _parse_invariants(data.get("invariants", []), path)

    return Spec(
        path=path,
        version=1,
        target=target,
        kind="function",
        cases=cases,
        invariants=invariants,
    )


def _parse_case(raw: Any, index: int, path: Path, seen: set[str]) -> Case:
    where = f"{path}: cases[{index}]"
    if not isinstance(raw, dict):
        raise SpecError(f"{where}: each case must be a mapping")

    unknown = sorted(set(raw) - _CASE_KEYS)
    if unknown:
        raise SpecError(f"{where}: unknown field(s): {', '.join(unknown)}")

    name = raw.get("name")
    if not isinstance(name, str) or not name.strip():
        raise SpecError(f"{where}: case name must be a non-empty string")
    name = name.strip()
    if name in seen:
        raise SpecError(f"{where}: duplicate case name {name!r}")
    seen.add(name)

    args = raw.get("args", [])
    if not isinstance(args, list):
        raise SpecError(f"{where} ({name}): args must be a list")

    kwargs = raw.get("kwargs", {})
    if not isinstance(kwargs, dict) or any(not isinstance(key, str) for key in kwargs):
        raise SpecError(f"{where} ({name}): kwargs must be a mapping of string keys")

    has_expect = "expect" in raw
    has_raises = "raises" in raw
    if has_expect == has_raises:
        raise SpecError(f"{where} ({name}): exactly one of 'expect' or 'raises' is required")

    raises: str | None = None
    if has_raises:
        raises = raw.get("raises")
        if not isinstance(raises, str) or not _DOTTED_NAME_RE.match(raises):
            raise SpecError(f"{where} ({name}): raises must name an exception type, got {raises!r}")

    return Case(
        name=name,
        args=tuple(args),
        kwargs=dict(kwargs),
        expect=raw.get("expect"),
        raises=raises,
    )


def _parse_invariants(raw: Any, path: Path) -> tuple[str, ...]:
    if raw is None:
        return ()
    if not isinstance(raw, list):
        raise SpecError(f"{path}: invariants must be a list of names")
    known = ", ".join(sorted(INVARIANTS))
    result: list[str] = []
    for name in raw:
        if not isinstance(name, str) or name not in INVARIANTS:
            raise SpecError(f"{path}: unknown invariant {name!r}; known invariants: {known}")
        if name not in result:
            result.append(name)
    return tuple(result)
