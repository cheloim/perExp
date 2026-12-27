"""Gate for the pure domain layer and its declarative specs.

Every module under ``app/domain/`` must:

* import only stdlib, Pydantic, dataclasses (stdlib), or other ``app.domain``
  modules (no FastAPI, SQLAlchemy, HTTP clients, or app adapters);
* declare its public API with a literal ``__all__`` (private ``_*.py`` files and
  ``__init__.py`` are skipped when they do not declare one);
* expose every function/class listed in ``__all__`` at runtime; and
* cover every exported function/class with a ``target`` in
  ``specs/domain/**/*.spec.yaml``.

Exit code is 0 only when all checks pass.
"""

from __future__ import annotations

import argparse
import ast
import importlib
import re
import sys
from dataclasses import dataclass, field
from pathlib import Path

import yaml

DEFAULT_BACKEND_DIR = Path(__file__).resolve().parents[1]
_TARGET_RE = re.compile(r"^([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*):([A-Za-z_]\w*)$")
_ALLOWED_EXTERNAL_TOP_LEVEL = {"pydantic"}


@dataclass
class ModuleInfo:
    name: str
    path: Path
    all_names: list[str]
    bindings: dict[str, str]


@dataclass
class ModuleReport:
    info: ModuleInfo
    errors: list[str] = field(default_factory=list)
    lines: list[str] = field(default_factory=list)


def _parse_tree(path: Path) -> ast.Module:
    try:
        source = path.read_text(encoding="utf-8")
        return ast.parse(source, filename=str(path))
    except (OSError, SyntaxError) as exc:
        raise ValueError(f"cannot parse {path}: {exc}") from exc


def _extract_all(tree: ast.Module) -> list[str] | None:
    value: ast.expr | None = None
    for node in tree.body:
        if isinstance(node, ast.Assign) and any(
            isinstance(target, ast.Name) and target.id == "__all__" for target in node.targets
        ):
            value = node.value
        elif (
            isinstance(node, ast.AnnAssign)
            and isinstance(node.target, ast.Name)
            and node.target.id == "__all__"
        ):
            value = node.value
    if value is None:
        return None
    if not isinstance(value, (ast.List, ast.Tuple)):
        raise ValueError("__all__ must be a literal list or tuple of strings")
    names: list[str] = []
    for element in value.elts:
        if not isinstance(element, ast.Constant) or not isinstance(element.value, str):
            raise ValueError("__all__ must be a literal list or tuple of strings")
        names.append(element.value)
    return names


def _bindings(tree: ast.Module) -> dict[str, str]:
    bindings: dict[str, str] = {}
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            bindings[node.name] = "function"
        elif isinstance(node, ast.ClassDef):
            bindings[node.name] = "class"
        elif isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name):
                    bindings[target.id] = "other"
        elif isinstance(node, ast.AnnAssign) and isinstance(node.target, ast.Name):
            bindings[node.target.id] = "other"
        elif isinstance(node, ast.Import):
            for alias in node.names:
                bindings[alias.asname or alias.name.split(".")[0]] = "other"
        elif isinstance(node, ast.ImportFrom):
            for alias in node.names:
                if alias.name != "*":
                    bindings[alias.asname or alias.name] = "other"
    return bindings


def _module_name(backend_dir: Path, path: Path) -> str:
    rel = path.relative_to(backend_dir).with_suffix("")
    parts = list(rel.parts)
    if parts and parts[-1] == "__init__":
        parts = parts[:-1]
    return ".".join(parts)


def _package_parts(backend_dir: Path, path: Path) -> list[str]:
    return list(path.relative_to(backend_dir).with_suffix("").parts[:-1])


def _forbidden_import_message(backend_dir: Path, path: Path, tree: ast.Module) -> list[str]:
    errors: list[str] = []
    package_parts = _package_parts(backend_dir, path)

    def check_absolute(module: str, names: list[str], lineno: int) -> None:
        if not module:
            return
        targets = [f"app.{name}" for name in names] if module == "app" else [module]
        for target in targets:
            parts = target.split(".")
            if parts[0] == "app":
                if len(parts) >= 2 and parts[:2] == ["app", "domain"]:
                    continue
                errors.append(
                    f"line {lineno}: forbidden import {target!r}; "
                    "app.domain may only import other app.domain modules"
                )
                continue
            top = parts[0]
            if top in sys.stdlib_module_names or top in _ALLOWED_EXTERNAL_TOP_LEVEL:
                continue
            errors.append(
                f"line {lineno}: forbidden import {target!r}; "
                "app.domain only allows stdlib, Pydantic, and other domain modules"
            )

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                check_absolute(alias.name, [], node.lineno)
        elif isinstance(node, ast.ImportFrom):
            names = [alias.name for alias in node.names if alias.name != "*"]
            if node.level:
                base_count = len(package_parts) - (node.level - 1)
                base = package_parts[: max(base_count, 0)]
                suffix = node.module.split(".") if node.module else []
                resolved = base + suffix
                if resolved[:2] != ["app", "domain"] or base_count <= 0:
                    target = ".".join(resolved) or "."
                    errors.append(
                        f"line {node.lineno}: relative import escapes app.domain ({target!r})"
                    )
                continue
            check_absolute(node.module or "", names, node.lineno)
    return errors


def _discover_modules(backend_dir: Path) -> tuple[list[ModuleInfo], list[str]]:
    domain_dir = backend_dir / "app" / "domain"
    if not domain_dir.is_dir():
        return [], [f"{backend_dir}/app/domain does not exist"]
    infos: list[ModuleInfo] = []
    errors: list[str] = []
    for path in sorted(domain_dir.rglob("*.py")):
        if "__pycache__" in path.parts:
            continue
        module_name = _module_name(backend_dir, path)
        rel_path = path.relative_to(backend_dir)
        try:
            tree = _parse_tree(path)
            all_names = _extract_all(tree)
        except ValueError as exc:
            errors.append(f"{module_name} ({rel_path}): {exc}")
            continue
        if all_names is None:
            if path.name.startswith("_"):
                continue
            errors.append(
                f"{module_name} ({rel_path}): does not declare __all__; "
                "declare the module's public API"
            )
            continue
        if path.name.startswith("_") and not all_names:
            continue
        purity_errors = _forbidden_import_message(backend_dir, path, tree)
        for message in purity_errors:
            errors.append(f"{module_name} ({rel_path}): {message}")
        infos.append(
            ModuleInfo(
                name=module_name,
                path=path,
                all_names=all_names,
                bindings=_bindings(tree),
            )
        )
    return infos, errors


def _load_spec_targets(backend_dir: Path) -> tuple[dict[str, Path], list[str]]:
    specs_dir = backend_dir / "specs" / "domain"
    if not specs_dir.is_dir():
        return {}, []
    targets: dict[str, Path] = {}
    errors: list[str] = []
    for path in sorted(specs_dir.rglob("*.spec.yaml")):
        rel_path = path.relative_to(backend_dir)
        try:
            data = yaml.safe_load(path.read_text(encoding="utf-8"))
        except (OSError, yaml.YAMLError) as exc:
            errors.append(f"{rel_path}: cannot read spec YAML: {exc}")
            continue
        if not isinstance(data, dict):
            errors.append(f"{rel_path}: spec must be a YAML mapping")
            continue
        target = data.get("target")
        if not isinstance(target, str) or not target.strip():
            errors.append(f"{rel_path}: missing string field 'target'")
            continue
        targets.setdefault(target.strip(), path)
    return targets, errors


def _target_source_file(backend_dir: Path, module_name: str) -> Path | None:
    module_path = backend_dir.joinpath(*module_name.split("."))
    for candidate in (module_path.with_suffix(".py"), module_path / "__init__.py"):
        if candidate.is_file():
            return candidate
    return None


def _validate_spec_targets(backend_dir: Path, targets: dict[str, Path]) -> list[str]:
    errors: list[str] = []
    binding_cache: dict[Path, dict[str, str]] = {}
    for target, spec_path in sorted(targets.items()):
        rel_spec = spec_path.relative_to(backend_dir)
        match = _TARGET_RE.match(target)
        if not match:
            errors.append(f"{rel_spec}: target {target!r} must look like 'module:function'")
            continue
        module_name, attr = match.groups()
        source = _target_source_file(backend_dir, module_name)
        if source is None:
            errors.append(
                f"{rel_spec}: target {target!r} does not exist (module {module_name!r} not found)"
            )
            continue
        if source not in binding_cache:
            try:
                binding_cache[source] = _bindings(_parse_tree(source))
            except ValueError as exc:
                errors.append(f"{rel_spec}: target {target!r}: {exc}")
                binding_cache[source] = {}
        if attr not in binding_cache[source]:
            errors.append(
                f"{rel_spec}: target {target!r} does not exist "
                f"(module {module_name!r} has no {attr!r})"
            )
    return errors


def _importable_errors(info: ModuleInfo) -> list[str]:
    try:
        module = importlib.import_module(info.name)
    except Exception as exc:  # noqa: BLE001 — surface any import failure
        return [f"cannot import {info.name}: {type(exc).__name__}: {exc}"]
    errors: list[str] = []
    for name in info.all_names:
        if not hasattr(module, name):
            errors.append(f"__all__ declares {name!r} but it is not importable from {info.name}")
    return errors


def run_gate(backend_dir: Path) -> tuple[int, list[str]]:
    backend_dir = backend_dir.resolve()
    sys.path.insert(0, str(backend_dir))
    importlib.invalidate_caches()

    lines: list[str] = [f"Domain Spec Gate — {backend_dir}"]
    global_errors: list[str] = []

    infos, discovery_errors = _discover_modules(backend_dir)
    global_errors.extend(discovery_errors)
    targets, spec_errors = _load_spec_targets(backend_dir)
    global_errors.extend(spec_errors)
    global_errors.extend(_validate_spec_targets(backend_dir, targets))

    reports: list[ModuleReport] = []
    required_total = 0
    covered_total = 0
    for info in infos:
        report = ModuleReport(info=info)
        # Runtime importability is authoritative for __all__ symbols. Syntax
        # errors were already reported during discovery.
        for message in _importable_errors(info):
            report.errors.append(message)

        required = sorted(
            name for name in info.all_names if info.bindings.get(name) in {"function", "class"}
        )
        required_total += len(required)
        for name in required:
            target_key = f"{info.name}:{name}"
            if target_key in targets:
                covered_total += 1
                rel_spec = targets[target_key].relative_to(backend_dir)
                report.lines.append(f"  ok    {name} -> {rel_spec}")
            else:
                report.lines.append(f"  FAIL  {name} -> no spec target")
                report.errors.append(
                    f"{name} is declared in __all__ but has no spec target ({target_key})"
                )
        for message in report.errors:
            global_errors.append(f"{info.name}: {message}")
        reports.append(report)

    for report in reports:
        lines.append(report.info.name)
        if not report.lines:
            lines.append("  (no exported functions/classes)")
        lines.extend(report.lines)

    if global_errors:
        lines.append("Errors:")
        for error in global_errors:
            lines.append(f"  - {error}")
        lines.append(
            f"FAILED: {len(global_errors)} error(s); "
            f"{covered_total}/{required_total} exported function/class "
            f"symbol(s) covered; {len(targets)} spec target(s)"
        )
        return 1, lines

    lines.append(
        f"OK: {len(infos)} module(s), {required_total} exported "
        f"function/class symbol(s) covered, {len(targets)} spec target(s)"
    )
    return 0, lines


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--backend-dir",
        type=Path,
        default=DEFAULT_BACKEND_DIR,
        help=f"Backend root containing app/ and specs/ (default: {DEFAULT_BACKEND_DIR})",
    )
    args = parser.parse_args(argv)
    code, lines = run_gate(args.backend_dir)
    print("\n".join(lines))
    return code


if __name__ == "__main__":
    raise SystemExit(main())
