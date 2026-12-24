"""Ratchet on source file size to keep complexity from concentrating.

Run from the repository root:

    python scripts/validate_file_size.py
    python scripts/validate_file_size.py --write-baseline

Scanned sources:

* ``src/backend/app/**/*.py`` (ignoring ``__pycache__``);
* ``src/frontend/src/**/*.{ts,tsx}``, excluding ``*.test.*``, ``__tests__``,
  ``types/generated`` and ``client-generated`` files.

Rules:

* A new file over 650 lines fails.
* A legacy file may not exceed ``max(650, baseline[path])``. Existing files over
  650 lines are frozen in ``config/file_size_baseline.json`` by
  ``--write-baseline`` and cannot grow.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

THRESHOLD = 650
DEFAULT_ROOT = Path.cwd()
BASELINE_PATH = Path("config/file_size_baseline.json")
BACKEND_ROOT = Path("src/backend/app")
FRONTEND_ROOT = Path("src/frontend/src")


def _is_frontend_source(path: Path, frontend_root: Path) -> bool:
    if path.suffix not in {".ts", ".tsx"}:
        return False
    if ".test." in path.name:
        return False
    if "client-generated" in path.name:
        return False
    rel_parts = path.relative_to(frontend_root).parts
    if "__tests__" in rel_parts:
        return False
    for index in range(len(rel_parts) - 1):
        if rel_parts[index] == "types" and rel_parts[index + 1] == "generated":
            return False
    return True


def _iter_sources(root: Path) -> list[Path]:
    sources: list[Path] = []
    backend_root = root / BACKEND_ROOT
    if backend_root.is_dir():
        for path in sorted(backend_root.rglob("*.py")):
            if "__pycache__" in path.parts:
                continue
            sources.append(path)

    frontend_root = root / FRONTEND_ROOT
    if frontend_root.is_dir():
        for path in sorted(frontend_root.rglob("*")):
            if path.is_file() and _is_frontend_source(path, frontend_root):
                sources.append(path)
    return sources


def scan(root: Path) -> dict[str, int]:
    counts: dict[str, int] = {}
    for path in _iter_sources(root):
        try:
            text = path.read_text(encoding="utf-8")
        except OSError as exc:
            raise ValueError(f"cannot read {path}: {exc}") from exc
        counts[path.relative_to(root).as_posix()] = len(text.splitlines())
    return counts


def _load_baseline(path: Path) -> dict[str, int]:
    if not path.exists():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    return {str(file): int(lines) for file, lines in (data.get("files") or {}).items()}


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Ratchet source file size.")
    parser.add_argument(
        "--root",
        type=Path,
        default=DEFAULT_ROOT,
        help="Repository root containing src/ and config/ (default: cwd)",
    )
    parser.add_argument("--write-baseline", action="store_true")
    args = parser.parse_args(argv)

    root = args.root.resolve()
    try:
        counts = scan(root)
    except ValueError as exc:
        print(f"file size: FAILED: {exc}", file=sys.stderr)
        return 1

    baseline_file = root / BASELINE_PATH
    if args.write_baseline:
        legacy = {
            file: lines for file, lines in sorted(counts.items()) if lines > THRESHOLD
        }
        baseline_file.parent.mkdir(parents=True, exist_ok=True)
        baseline_file.write_text(
            json.dumps({"threshold": THRESHOLD, "files": legacy}, indent=2) + "\n",
            encoding="utf-8",
        )
        print(f"wrote {baseline_file} with {len(legacy)} legacy file(s)")
        return 0

    baseline = _load_baseline(baseline_file)
    errors: list[str] = []
    for file, lines in sorted(counts.items()):
        frozen = baseline.get(file)
        allowed = max(THRESHOLD, frozen or 0)
        if lines > allowed:
            if frozen is not None and frozen > THRESHOLD:
                detail = f"supera el baseline congelado de {frozen}"
            else:
                detail = f"supera el máximo de {THRESHOLD} para archivos nuevos"
            errors.append(f"{file}: {lines} líneas; {detail} (máximo {allowed})")

    if errors:
        for error in errors:
            print(error)
        print(f"file size: FAILED ({len(errors)} archivo(s))")
        return 1

    legacy_count = sum(1 for lines in counts.values() if lines > THRESHOLD)
    print(
        f"file size: OK ({len(counts)} archivos revisados, "
        f"{legacy_count} legado(s) sobre {THRESHOLD} líneas)"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
