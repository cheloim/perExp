"""Generic harness for declarative domain specs."""

from .invariants import INVARIANTS, Invariant
from .loader import load_spec, parse_spec
from .models import Case, Spec, SpecError
from .runner import Outcome, TargetResolutionError, invoke_target, resolve_target, run_case

__all__ = [
    "INVARIANTS",
    "Case",
    "Invariant",
    "Outcome",
    "Spec",
    "SpecError",
    "TargetResolutionError",
    "invoke_target",
    "load_spec",
    "parse_spec",
    "resolve_target",
    "run_case",
]
