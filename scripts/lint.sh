#!/bin/bash
set -e

# Lint script for Oikonomia (creditCardAnalyzer)
# Usage:
#   ./scripts/lint.sh          # Check mode (reports errors)
#   ./scripts/lint.sh --fix    # Auto-fix mode
#
# This script runs static checks only (lint, format, typecheck) for frontend and backend.
# Tests run via ./scripts/verify.sh.
# See .sdd/guides/local-linting.md for details.

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
FIX_MODE="${1:-}"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

failed=0

run_linter() {
    local name="$1"
    local cmd="$2"
    local dir="$3"

    echo -e "${YELLOW}[$name]${NC} Running..."
    if (cd "$dir" && eval "$cmd"); then
        echo -e "${GREEN}[$name]${NC} Passed"
    else
        echo -e "${RED}[$name]${NC} FAILED"
        failed=1
    fi
    echo ""
}

echo "=== Frontend Linting ==="
run_linter "ESLint" "npm run lint" "$PROJECT_ROOT/src/frontend"

if [ "$FIX_MODE" = "--fix" ]; then
    run_linter "Prettier" "npx prettier --write src/" "$PROJECT_ROOT/src/frontend"
else
    run_linter "Prettier" "npx prettier --check src/" "$PROJECT_ROOT/src/frontend"
fi

run_linter "TypeScript" "npm run typecheck" "$PROJECT_ROOT/src/frontend"

echo "=== Backend Linting ==="
run_linter "Ruff Lint" "ruff check app/ tests/" "$PROJECT_ROOT/src/backend"

if [ "$FIX_MODE" = "--fix" ]; then
    run_linter "Ruff Format" "ruff format app/ tests/" "$PROJECT_ROOT/src/backend"
else
    run_linter "Ruff Format" "ruff format --check app/ tests/" "$PROJECT_ROOT/src/backend"
fi

run_linter "MyPy" "mypy app/" "$PROJECT_ROOT/src/backend"
run_linter "Architecture" "python scripts/validate_architecture.py" "$PROJECT_ROOT"
run_linter "File Size" "python scripts/validate_file_size.py" "$PROJECT_ROOT"
run_linter "Silent Excepts" "python scripts/validate_excepts.py" "$PROJECT_ROOT"
run_linter "CSS Classes" "python scripts/validate_css_classes.py" "$PROJECT_ROOT"

if [ "$failed" -eq 0 ]; then
    echo -e "${GREEN}All linters passed${NC}"
    exit 0
else
    echo -e "${RED}Some linters failed${NC}"
    exit 1
fi
