"""Resolve spec targets and execute their cases and invariants."""

from __future__ import annotations

import builtins
import copy
import importlib
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any

from .invariants import INVARIANTS
from .models import Case, Spec, SpecError


class TargetResolutionError(SpecError):
    """The spec target module/function cannot be imported or is not callable."""


@dataclass(frozen=True)
class Outcome:
    value: Any = None
    exception: Exception | None = None


def resolve_target(target: str) -> Callable[..., Any]:
    module_name, _, attr = target.partition(":")
    if not module_name or not attr:
        raise TargetResolutionError(f"invalid target {target!r}; expected 'module:function'")
    try:
        module = importlib.import_module(module_name)
    except Exception as exc:  # noqa: BLE001 — report any import failure clearly
        raise TargetResolutionError(
            f"target {target!r}: cannot import module {module_name!r}: {type(exc).__name__}: {exc}"
        ) from exc
    try:
        func = getattr(module, attr)
    except AttributeError as exc:
        raise TargetResolutionError(
            f"target {target!r}: module {module_name!r} has no attribute {attr!r}"
        ) from exc
    if not callable(func):
        raise TargetResolutionError(f"target {target!r}: attribute {attr!r} is not callable")
    return func


def invoke_target(target: Callable[..., Any], case: Case) -> Outcome:
    try:
        return Outcome(value=target(*copy.deepcopy(case.args), **copy.deepcopy(case.kwargs)))
    except Exception as exc:  # noqa: BLE001 — the spec may expect this exception
        return Outcome(exception=exc)


def _resolve_exception(name: str) -> type[BaseException]:
    if "." in name:
        module_name, _, attr = name.rpartition(".")
        try:
            obj = getattr(importlib.import_module(module_name), attr)
        except Exception as exc:  # noqa: BLE001 — report bad exception paths
            raise SpecError(
                f"cannot resolve exception {name!r}: {type(exc).__name__}: {exc}"
            ) from exc
    else:
        obj = getattr(builtins, name, None)
    if not isinstance(obj, type) or not issubclass(obj, BaseException):
        raise SpecError(f"unknown exception type {name!r}; use a builtin name or module.Class")
    return obj


def run_case(spec: Spec, case: Case) -> Any:
    """Execute one case and return the target's value when it succeeds."""
    target = resolve_target(spec.target)
    label = f"{spec.path.name}::{case.name}"
    outcome = invoke_target(target, case)

    if case.raises is not None:
        exc_type = _resolve_exception(case.raises)
        if outcome.exception is None:
            raise AssertionError(f"{label}: expected {case.raises} but returned {outcome.value!r}")
        if not isinstance(outcome.exception, exc_type):
            raise AssertionError(
                f"{label}: expected {case.raises} but raised "
                f"{type(outcome.exception).__name__}: {outcome.exception}"
            )
    else:
        if outcome.exception is not None:
            raise AssertionError(
                f"{label}: raised {type(outcome.exception).__name__}: {outcome.exception}"
            ) from outcome.exception
        if outcome.value != case.expect:
            raise AssertionError(f"{label}: expected {case.expect!r}, got {outcome.value!r}")

    for invariant_name in spec.invariants:
        INVARIANTS[invariant_name].check(target, case, label)

    return outcome.value
