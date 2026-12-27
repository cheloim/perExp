"""Behavior tests for the architecture and file-size guardrail scripts."""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[3]
ARCHITECTURE = REPO_ROOT / "scripts" / "validate_architecture.py"
FILE_SIZE = REPO_ROOT / "scripts" / "validate_file_size.py"


def _write(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def _run(script: Path, root: Path, *extra: str) -> subprocess.CompletedProcess[str]:
    command = [sys.executable, str(script), "--root", str(root), *extra]
    return subprocess.run(command, capture_output=True, text=True)


def _backend_file(root: Path, rel: str, source: str) -> Path:
    path = root / "src" / "backend" / "app" / rel
    _write(path, source)
    return path


def _lines(count: int) -> str:
    return "x = 1\n" * count


# ── validate_architecture.py ───────────────────────────────


def test_architecture_accepts_allowed_imports(tmp_path: Path) -> None:
    _backend_file(tmp_path, "database.py", "import os\n")
    _backend_file(tmp_path, "routers/api.py", "from app.services.service import run\n")
    _backend_file(
        tmp_path,
        "services/service.py",
        "from app.models.expense import Expense\n"
        "from app.database import SessionLocal\n"
        "from app.runtime import START_TIME\n",
    )
    _backend_file(
        tmp_path,
        "models/expense.py",
        "from app.database import Base\nfrom app.text_search import build_search_grams\n",
    )
    _backend_file(tmp_path, "schemas/expense.py", "from app.models.expense import Expense\n")
    _backend_file(tmp_path, "admin/panel.py", "from app.services.service import run\n")
    _backend_file(tmp_path, "tasks/job.py", "from app.services.service import run\n")
    _backend_file(tmp_path, "telegram/bot.py", "from app.services.service import run\n")
    _backend_file(tmp_path, "whatsapp/bot.py", "from app.services.service import run\n")
    _backend_file(tmp_path, "domain/rules.py", "from app.domain.money import format_money\n")

    result = _run(ARCHITECTURE, tmp_path)

    assert result.returncode == 0, result.stdout + result.stderr


@pytest.mark.parametrize(
    ("layer", "statement", "target"),
    [
        ("services", "from app.routers.api import router", "app.routers.api"),
        ("services", "import app.routers.api", "app.routers.api"),
        ("admin", "from app.routers.health import _start_time", "app.routers.health"),
        ("tasks", "from ..routers.api import router", "app.routers.api"),
    ],
)
def test_architecture_rejects_router_import_from_non_router_layers(
    tmp_path: Path, layer: str, statement: str, target: str
) -> None:
    _backend_file(tmp_path, "routers/api.py", "router = None\n")
    source = _backend_file(tmp_path, f"{layer}/module.py", statement + "\n")

    result = _run(ARCHITECTURE, tmp_path)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    rel = source.relative_to(tmp_path).as_posix()
    module = "app." + layer + ".module"
    assert f"{rel}:1: {module} no puede importar {target}" in output


@pytest.mark.parametrize(
    ("rel", "statement", "target"),
    [
        (
            "models/expense.py",
            "from app.services.expense_search import x",
            "app.services.expense_search",
        ),
        ("schemas/expense.py", "from app.database import Base", "app.database"),
        ("domain/rules.py", "import app.telegram.bot", "app.telegram.bot"),
        ("database.py", "from app.services.encryption import x", "app.services.encryption"),
    ],
)
def test_architecture_rejects_inward_layer_violations(
    tmp_path: Path, rel: str, statement: str, target: str
) -> None:
    _backend_file(tmp_path, rel, statement + "\n")

    result = _run(ARCHITECTURE, tmp_path)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "no puede importar " + target in output


def test_architecture_accepts_current_repository() -> None:
    result = _run(ARCHITECTURE, REPO_ROOT)

    assert result.returncode == 0, result.stdout + result.stderr


# ── validate_file_size.py ──────────────────────────────────


def test_file_size_rejects_new_file_over_limit(tmp_path: Path) -> None:
    _write(tmp_path / "src" / "backend" / "app" / "new.py", _lines(651))

    result = _run(FILE_SIZE, tmp_path)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert "src/backend/app/new.py" in output
    assert "651" in output


def test_file_size_accepts_new_file_at_limit_and_legacy_baseline(tmp_path: Path) -> None:
    legacy = "src/frontend/src/pages/Legacy.tsx"
    _write(tmp_path / legacy, "// line\n" * 700)
    _write(
        tmp_path / "config" / "file_size_baseline.json",
        json.dumps({"threshold": 650, "files": {legacy: 700}}),
    )
    _write(tmp_path / "src" / "frontend" / "src" / "pages" / "New.tsx", "// line\n" * 650)

    result = _run(FILE_SIZE, tmp_path)

    assert result.returncode == 0, result.stdout + result.stderr


def test_file_size_rejects_legacy_file_that_grows(tmp_path: Path) -> None:
    legacy = "src/backend/app/services/legacy.py"
    _write(tmp_path / legacy, _lines(701))
    _write(
        tmp_path / "config" / "file_size_baseline.json",
        json.dumps({"threshold": 650, "files": {legacy: 700}}),
    )

    result = _run(FILE_SIZE, tmp_path)

    assert result.returncode != 0
    output = result.stdout + result.stderr
    assert legacy in output
    assert "701" in output


def test_file_size_ignores_tests_and_generated_code(tmp_path: Path) -> None:
    frontend = tmp_path / "src" / "frontend" / "src"
    _write(frontend / "pages" / "Big.test.tsx", "// line\n" * 900)
    _write(frontend / "__tests__" / "big.ts", "// line\n" * 900)
    _write(frontend / "types" / "generated" / "api.ts", "// line\n" * 900)
    _write(frontend / "api" / "client-generated.ts", "// line\n" * 900)

    result = _run(FILE_SIZE, tmp_path)

    assert result.returncode == 0, result.stdout + result.stderr


def test_file_size_write_baseline_freezes_only_legacy_files(tmp_path: Path) -> None:
    legacy = "src/backend/app/services/legacy.py"
    _write(tmp_path / legacy, _lines(700))
    _write(tmp_path / "src" / "backend" / "app" / "fresh.py", _lines(600))

    write = _run(FILE_SIZE, tmp_path, "--write-baseline")

    assert write.returncode == 0, write.stdout + write.stderr
    baseline = json.loads((tmp_path / "config" / "file_size_baseline.json").read_text())
    assert baseline["files"] == {legacy: 700}
    assert _run(FILE_SIZE, tmp_path).returncode == 0

    _write(tmp_path / legacy, _lines(701))
    check = _run(FILE_SIZE, tmp_path)
    assert check.returncode != 0
    assert legacy in check.stdout + check.stderr


def test_file_size_accepts_current_repository() -> None:
    result = _run(FILE_SIZE, REPO_ROOT)

    assert result.returncode == 0, result.stdout + result.stderr
