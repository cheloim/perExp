#!/usr/bin/env node
/**
 * Gate for frontend declarative domain specs.
 *
 * Checks that:
 *  - every `src/frontend/specs/**\/*.spec.yaml` parses with the shared loader
 *    (schema, unknown fields, expect/raises, invariants);
 *  - every spec target points to an existing TypeScript module whose exported
 *    function (or nested member path such as `expenseQueryKeys.list`) imports
 *    and is callable;
 *  - every target registered in PURE_MODULE_TARGETS is covered by a spec.
 *
 * Exit code is 0 only when all checks pass.
 */

import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Node 22.6-22.17 only imports .ts files with --experimental-strip-types.
// Re-exec once with the flag when the runtime does not enable it by default.
if (!process.features?.typescript && !process.env.SPEC_GATE_FRONTEND_REEXEC) {
  const result = spawnSync(
    process.execPath,
    ["--experimental-strip-types", ...process.argv.slice(1)],
    {
      stdio: "inherit",
      env: { ...process.env, SPEC_GATE_FRONTEND_REEXEC: "1" },
    },
  );
  if (result.error) {
    console.error(`spec_gate_frontend: cannot enable TypeScript stripping: ${result.error.message}`);
    process.exit(1);
  }
  process.exit(result.status ?? 1);
}

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const DEFAULT_FRONTEND_DIR = resolve(SCRIPT_DIR, "..", "src", "frontend");

/**
 * Pure helpers that must keep at least one declarative case.
 *
 * Side-effectful or environment-dependent helpers (sessionStorage/localStorage,
 * DOM downloads, QueryClient invalidation, Date-argument helpers) stay in
 * imperative Vitest tests and are intentionally not listed here.
 */
const PURE_MODULE_TARGETS = {
  "src/utils/money.ts": ["formatMoney", "formatMoneyTotals"],
  "src/utils/pagination.ts": ["paginationLabel", "hasMorePages"],
  "src/utils/period.ts": ["isMonth", "parseMonth", "shiftMonth", "formatMonth"],
  "src/utils/paymentMethod.ts": ["matchPaymentTag"],
  "src/utils/dateRange.ts": ["monthRange", "presetLabel", "parseDateRangePreset"],
  "src/utils/expenseQueries.ts": ["expenseQueryKeys.list", "expenseQueryKeys.stats"],
  "src/utils/savedViews.ts": ["buildSavedView", "addSavedView", "removeSavedView"],
  "src/utils/whatsNew.ts": ["shouldShowWhatsNew"],
  "src/utils/csv.ts": ["toCsv"],
  "src/utils/notifications.ts": [
    "resolveNotificationTarget",
    "getNotifActionLabel",
    "getNotifIcon",
  ],
};

function parseArgs(argv) {
  let frontendDir = DEFAULT_FRONTEND_DIR;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--frontend-dir") {
      const value = argv[index + 1];
      if (!value) throw new Error("--frontend-dir requires a path");
      frontendDir = resolve(value);
      index += 1;
    } else if (argv[index] === "--help" || argv[index] === "-h") {
      console.log("Usage: node scripts/spec_gate_frontend.mjs [--frontend-dir PATH]");
      process.exit(0);
    } else {
      throw new Error(`unknown argument: ${argv[index]}`);
    }
  }
  return { frontendDir };
}

function findSpecFiles(dir) {
  let entries;
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries.sort()) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      files.push(...findSpecFiles(full));
    } else if (entry.endsWith(".spec.yaml")) {
      files.push(full);
    }
  }
  return files;
}

async function checkTarget(frontendDir, target) {
  const colon = target.indexOf(":");
  const modulePath = target.slice(0, colon);
  const attributePath = target.slice(colon + 1).split(".");
  const source = resolve(frontendDir, modulePath);
  if (!source.startsWith(frontendDir + sep)) {
    return `target '${target}' escapes the frontend directory`;
  }
  try {
    if (!statSync(source).isFile()) {
      return `target '${target}' does not exist (module '${modulePath}' not found)`;
    }
  } catch {
    return `target '${target}' does not exist (module '${modulePath}' not found)`;
  }

  let module;
  try {
    module = await import(pathToFileURL(source).href);
  } catch (error) {
    return `target '${target}': cannot import module '${modulePath}': ${
      error instanceof Error ? error.message : String(error)
    }`;
  }

  let current = module;
  const traversed = [];
  for (const attribute of attributePath) {
    traversed.push(attribute);
    if (
      current === null ||
      current === undefined ||
      (typeof current !== "object" && typeof current !== "function") ||
      !(attribute in current)
    ) {
      return `target '${target}' does not exist (module '${modulePath}' has no '${traversed.join(".")}')`;
    }
    current = current[attribute];
  }
  if (typeof current !== "function") {
    return `target '${target}': '${attributePath.join(".")}' is not callable`;
  }
  return null;
}

async function runGate(frontendDir) {
  frontendDir = resolve(frontendDir);
  const lines = [`Domain Spec Gate (frontend) — ${frontendDir}`];
  const errors = [];

  const loaderUrl = pathToFileURL(join(frontendDir, "src", "specs", "loader.ts")).href;
  let loader;
  try {
    loader = await import(loaderUrl);
  } catch (error) {
    lines.push(
      `FAILED: cannot load spec loader: ${error instanceof Error ? error.message : String(error)}`,
    );
    return { code: 1, lines };
  }

  const specDir = join(frontendDir, "specs");
  const specFiles = findSpecFiles(specDir);
  if (specFiles.length === 0) {
    errors.push(`${relative(frontendDir, specDir)} has no *.spec.yaml files`);
  }

  const targets = new Map();
  for (const file of specFiles) {
    const relPath = relative(frontendDir, file);
    let spec;
    try {
      spec = loader.loadSpec(file);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      errors.push(`${relPath}: ${message}`);
      lines.push(`FAIL ${relPath}: ${message}`);
      continue;
    }

    if (!targets.has(spec.target)) {
      const error = await checkTarget(frontendDir, spec.target);
      if (error) {
        errors.push(`${relPath}: ${error}`);
        lines.push(`FAIL ${relPath} -> ${spec.target}`);
      } else {
        targets.set(spec.target, relPath);
        lines.push(`ok   ${relPath} -> ${spec.target} (${spec.cases.length} case(s))`);
      }
    } else {
      targets.set(spec.target, relPath);
      lines.push(`ok   ${relPath} -> ${spec.target} (${spec.cases.length} case(s))`);
    }
  }

  let covered = 0;
  let required = 0;
  for (const [modulePath, symbols] of Object.entries(PURE_MODULE_TARGETS)) {
    for (const symbol of symbols) {
      required += 1;
      const target = `${modulePath}:${symbol}`;
      if (targets.has(target)) {
        covered += 1;
      } else {
        errors.push(`required pure target '${target}' has no spec`);
      }
    }
  }

  if (errors.length > 0) {
    lines.push("Errors:");
    for (const error of errors) lines.push(`  - ${error}`);
    lines.push(
      `FAILED: ${errors.length} error(s); ${covered}/${required} required pure target(s) covered; ` +
        `${targets.size} spec target(s)`,
    );
    return { code: 1, lines };
  }

  lines.push(
    `OK: ${specFiles.length} spec file(s), ${covered}/${required} required pure target(s) covered, ` +
      `${targets.size} spec target(s)`,
  );
  return { code: 0, lines };
}

const { frontendDir } = parseArgs(process.argv.slice(2));
const { code, lines } = await runGate(frontendDir);
console.log(lines.join("\n"));
process.exitCode = code;
