"""Validate backend layer boundaries of the modular monolith.

Run from the repository root:

    python scripts/validate_architecture.py
    python scripts/validate_architecture.py --root /path/to/fake/repo

Rules (checked with the AST, without importing application code):

* Non-router layers (``app.services``, ``app.tasks``, ``app.telegram``,
  ``app.whatsapp``, ``app.models``, ``app.schemas``, ``app.admin``) may not
  import ``app.routers``. ``app.domain`` purity is already enforced by
  ``src/backend/scripts/spec_gate.py``.
* Inner layers may only depend inward: ``app.models`` may not import
  ``app.routers``, ``app.services``, ``app.tasks``, ``app.telegram`` or
  ``app.whatsapp``; ``app.schemas`` and ``app.domain`` additionally may not
  import ``app.database``. Models are allowed to import ``app.database`` for
  the SQLAlchemy ``Base``, which is the persistence primitives layer.
* ``app/database.py`` does not import any application layer.

Exit code is 0 only when there are no violations.
"""

from __future__ import annotations

import argparse
import ast
import sys
from pathlib import Path

DEFAULT_ROOT = Path.cwd()
APP_DIR = Path("src/backend/app")

ROUTER_FORBIDDEN_LAYERS = (
    "services",
    "tasks",
    "telegram",
    "whatsapp",
    "models",
    "schemas",
    "admin",
)

INWARD_FORBIDDEN = (
    "app.routers",
    "app.services",
    "app.tasks",
    "app.telegram",
    "app.whatsapp",
)

FORBIDDEN_BY_LAYER: dict[str, tuple[str, ...]] = {
    **{layer: ("app.routers",) for layer in ROUTER_FORBIDDEN_LAYERS},
    "models": INWARD_FORBIDDEN,
    "schemas": (*INWARD_FORBIDDEN, "app.database"),
    "domain": (*INWARD_FORBIDDEN, "app.database"),
}

DATABASE_FORBIDDEN = (
    "app.routers",
    "app.services",
    "app.tasks",
    "app.telegram",
    "app.whatsapp",
    "app.models",
    "app.schemas",
    "app.admin",
    "app.domain",
)


def _module_info(app_dir: Path, path: Path) -> tuple[str, list[str]]:
    """Return the dotted module name and its package parts (relative to app/)."""
    rel = path.relative_to(app_dir).with_suffix("")
    parts = list(rel.parts)
    if parts and parts[-1] == "__init__":
        parts = parts[:-1]
    package_parts = ["app", *rel.parts[:-1]]
    return ".".join(["app", *parts]), package_parts


def _import_targets(
    node: ast.Import | ast.ImportFrom, package_parts: list[str]
) -> list[str]:
    """Return every absolute ``app.*`` target referenced by an import node."""
    if isinstance(node, ast.Import):
        return [alias.name for alias in node.names if alias.name.startswith("app.")]

    names = [alias.name for alias in node.names if alias.name != "*"]
    if node.level:
        base_count = len(package_parts) - (node.level - 1)
        base = package_parts[: max(base_count, 0)]
        suffix = node.module.split(".") if node.module else []
        resolved_parts = base + suffix
    else:
        resolved_parts = (node.module or "").split(".") if node.module else []

    if not resolved_parts or resolved_parts[0] != "app":
        return []

    resolved = ".".join(resolved_parts)
    targets = [resolved]
    # ``from app import routers`` / ``from .. import routers`` reference
    # submodules that appear as imported names, not in the module field.
    if resolved_parts == ["app"]:
        targets.extend(f"app.{name}" for name in names)
    return targets


def _matches(target: str, forbidden: tuple[str, ...]) -> str | None:
    for prefix in forbidden:
        if target == prefix or target.startswith(prefix + "."):
            return prefix
    return None


def scan(root: Path) -> tuple[list[str], int]:
    app_dir = root / APP_DIR
    violations: list[str] = []
    file_count = 0

    if not app_dir.is_dir():
        return [f"{APP_DIR}: directory does not exist"], 0

    for path in sorted(app_dir.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        file_count += 1
        rel_path = path.relative_to(root).as_posix()
        module_name, package_parts = _module_info(app_dir, path)
        try:
            tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        except (OSError, SyntaxError) as exc:
            violations.append(f"{rel_path}: no se pudo analizar: {exc}")
            continue

        relative_parts = path.relative_to(app_dir).parts
        rel_no_suffix = path.relative_to(app_dir).with_suffix("").parts
        if rel_no_suffix == ("database",):
            forbidden = DATABASE_FORBIDDEN
        elif len(relative_parts) > 1 and relative_parts[0] in FORBIDDEN_BY_LAYER:
            forbidden = FORBIDDEN_BY_LAYER[relative_parts[0]]
        else:
            continue

        reported: set[tuple[int, str]] = set()
        for node in ast.walk(tree):
            if not isinstance(node, (ast.Import, ast.ImportFrom)):
                continue
            for target in _import_targets(node, package_parts):
                prefix = _matches(target, forbidden)
                if prefix is None:
                    continue
                key = (node.lineno, target)
                if key in reported:
                    continue
                reported.add(key)
                violations.append(
                    f"{rel_path}:{node.lineno}: {module_name} no puede importar {target}"
                )

    violations.sort()
    return violations, file_count


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Validate backend modular-monolith boundaries."
    )
    parser.add_argument(
        "--root",
        type=Path,
        default=DEFAULT_ROOT,
        help="Repository root containing src/backend/app (default: cwd)",
    )
    args = parser.parse_args(argv)

    root = args.root.resolve()
    violations, file_count = scan(root)
    if violations:
        for violation in violations:
            print(violation)
        print(f"architecture: FAILED ({len(violations)} violación(es))")
        return 1
    print(f"architecture: OK ({file_count} archivos revisados, sin violaciones)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
