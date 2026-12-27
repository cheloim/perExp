"""Behavior tests for the generic declarative-spec harness."""

from __future__ import annotations

from pathlib import Path

import pytest

from tests.spec_support import (
    SpecError,
    TargetResolutionError,
    load_spec,
    run_case,
)


def _write(path: Path, text: str) -> Path:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return path


def test_valid_spec_runs_expect_raises_kwargs_and_invariants(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    _write(
        tmp_path / "spec_harness_fixture_ok.py",
        "def add(left, right=0):\n"
        "    return left + right\n"
        "\n"
        "def reject(value):\n"
        "    if value < 0:\n"
        "        raise ValueError('negative')\n"
        "    return value\n",
    )
    monkeypatch.syspath_prepend(str(tmp_path))

    ok_spec = load_spec(
        _write(
            tmp_path / "add.spec.yaml",
            """
            version: 1
            target: spec_harness_fixture_ok:add
            kind: function
            invariants: [deterministic]
            cases:
              - name: "adds positional and keyword args"
                args: [2]
                kwargs: {right: 3}
                expect: 5
            """,
        )
    )
    assert run_case(ok_spec, ok_spec.cases[0]) == 5

    raises_spec = load_spec(
        _write(
            tmp_path / "reject.spec.yaml",
            """
            version: 1
            target: spec_harness_fixture_ok:reject
            kind: function
            cases:
              - name: "rejects negative input"
                args: [-1]
                raises: ValueError
            """,
        )
    )
    run_case(raises_spec, raises_spec.cases[0])


def test_unknown_invariant_is_rejected_with_known_catalog(tmp_path: Path) -> None:
    spec_path = _write(
        tmp_path / "bad-invariant.spec.yaml",
        """
        version: 1
        target: builtins:len
        kind: function
        invariants: [teleportation]
        cases:
          - name: "works"
            args: [[1, 2]]
            expect: 2
        """,
    )
    with pytest.raises(SpecError, match="unknown invariant.*teleportation.*deterministic"):
        load_spec(spec_path)


def test_missing_target_module_and_attribute_raise_clear_errors(
    tmp_path: Path,
) -> None:
    missing_module = load_spec(
        _write(
            tmp_path / "missing-module.spec.yaml",
            """
            version: 1
            target: no_such_domain_module_xyz:run
            kind: function
            cases:
              - name: "case"
                expect: 1
            """,
        )
    )
    with pytest.raises(TargetResolutionError, match="cannot import module"):
        run_case(missing_module, missing_module.cases[0])

    missing_attr = load_spec(
        _write(
            tmp_path / "missing-attr.spec.yaml",
            """
            version: 1
            target: builtins:no_such_builtin_xyz
            kind: function
            cases:
              - name: "case"
                expect: 1
            """,
        )
    )
    with pytest.raises(TargetResolutionError, match="has no attribute"):
        run_case(missing_attr, missing_attr.cases[0])


def test_schema_rejects_case_without_expect_or_raises(tmp_path: Path) -> None:
    spec_path = _write(
        tmp_path / "bad-case.spec.yaml",
        """
        version: 1
        target: builtins:len
        kind: function
        cases:
          - name: "incomplete"
            args: [[1]]
        """,
    )
    with pytest.raises(SpecError, match="exactly one of 'expect' or 'raises'"):
        load_spec(spec_path)
