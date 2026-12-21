"""Behavior tests for the pure-domain spec gate script."""

from __future__ import annotations

import subprocess
import sys
import textwrap
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
GATE = BACKEND_DIR / "scripts" / "spec_gate.py"


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(textwrap.dedent(text), encoding="utf-8")


def _make_backend(
    tmp_path: Path,
    module_source: str,
    specs: dict[str, str] | None = None,
) -> Path:
    root = tmp_path / "backend"
    _write(root / "app" / "__init__.py", "")
    _write(root / "app" / "domain" / "__init__.py", "")
    _write(root / "app" / "domain" / "rules.py", module_source)
    for name, content in (specs or {}).items():
        _write(root / "specs" / "domain" / name, content)
    return root


def _run_gate(backend_dir: Path | None = None) -> subprocess.CompletedProcess[str]:
    command = [sys.executable, str(GATE)]
    if backend_dir is not None:
        command.extend(["--backend-dir", str(backend_dir)])
    return subprocess.run(command, capture_output=True, text=True)


def _spec(target: str, case_name: str = "case") -> str:
    return f"""\
    version: 1
    target: {target}
    kind: function
    cases:
      - name: "{case_name}"
        args: [2]
        expect: 4
    """


def test_gate_accepts_declared_domain_covered_by_spec(tmp_path: Path) -> None:
    root = _make_backend(
        tmp_path,
        """
        __all__ = ["double"]

        def double(value):
            return value * 2
        """,
        {"rules.spec.yaml": _spec("app.domain.rules:double")},
    )
    result = _run_gate(root)
    assert result.returncode == 0, result.stdout + result.stderr
    assert "app.domain.rules" in result.stdout
    assert "double" in result.stdout
    assert "OK" in result.stdout


def test_gate_rejects_declared_function_without_spec(tmp_path: Path) -> None:
    root = _make_backend(
        tmp_path,
        """
        __all__ = ["double", "triple"]

        def double(value):
            return value * 2

        def triple(value):
            return value * 3
        """,
        {"rules.spec.yaml": _spec("app.domain.rules:double")},
    )
    result = _run_gate(root)
    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "triple" in output
    assert "no spec target" in output


def test_gate_rejects_missing_symbol_listed_in_all(tmp_path: Path) -> None:
    root = _make_backend(
        tmp_path,
        """
        __all__ = ["double", "ghost"]

        def double(value):
            return value * 2
        """,
        {"rules.spec.yaml": _spec("app.domain.rules:double")},
    )
    result = _run_gate(root)
    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "ghost" in output
    assert "not importable" in output


def test_gate_rejects_spec_target_that_does_not_exist(tmp_path: Path) -> None:
    root = _make_backend(
        tmp_path,
        """
        __all__ = ["double"]

        def double(value):
            return value * 2
        """,
        {
            "rules.spec.yaml": _spec("app.domain.rules:double"),
            "ghost.spec.yaml": _spec("app.domain.rules:missing"),
        },
    )
    result = _run_gate(root)
    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "app.domain.rules:missing" in output
    assert "does not exist" in output


def test_gate_rejects_forbidden_domain_import(tmp_path: Path) -> None:
    root = _make_backend(
        tmp_path,
        """
        from fastapi import APIRouter

        __all__ = ["double"]

        def double(value):
            return value * 2
        """,
        {"rules.spec.yaml": _spec("app.domain.rules:double")},
    )
    result = _run_gate(root)
    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "forbidden import" in output
    assert "fastapi" in output


def test_gate_accepts_current_repository_domain() -> None:
    result = _run_gate()
    assert result.returncode == 0, result.stdout + result.stderr
    assert "app.domain.money" in result.stdout
    assert "format_money" in result.stdout
