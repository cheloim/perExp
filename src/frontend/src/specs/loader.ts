/** Load and validate declarative frontend domain specs from YAML files. */

import { readFileSync } from "node:fs";

import { parse } from "yaml";

import { INVARIANTS } from "./invariants.ts";
import { SpecError, type Spec, type SpecCase } from "./models.ts";

const TARGET_RE = /^src\/[A-Za-z0-9_./-]+\.(?:ts|tsx):[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
const RAISES_NAME_RE = /^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)*$/;
const TOP_LEVEL_KEYS = new Set(["version", "target", "kind", "cases", "invariants"]);
const CASE_KEYS = new Set(["name", "args", "kwargs", "expect", "raises"]);

const YAML_CUSTOM_TAGS = [{ tag: "!undefined", resolve: () => undefined }];

function isMapping(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function quote(value: unknown): string {
  return JSON.stringify(value) ?? String(value);
}

export function parseSpecText(text: string, path: string): Spec {
  let data: unknown;
  try {
    data = parse(text, { customTags: YAML_CUSTOM_TAGS });
  } catch (error) {
    throw new SpecError(
      `${path}: invalid YAML: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parseSpec(data, path);
}

export function loadSpec(path: string): Spec {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch (error) {
    throw new SpecError(
      `${path}: cannot read spec: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return parseSpecText(text, path);
}

export function parseSpec(data: unknown, path: string): Spec {
  if (!isMapping(data)) {
    throw new SpecError(`${path}: spec must be a YAML mapping`);
  }

  const unknown = Object.keys(data)
    .filter((key) => !TOP_LEVEL_KEYS.has(key))
    .sort();
  if (unknown.length > 0) {
    throw new SpecError(`${path}: unknown top-level field(s): ${unknown.join(", ")}`);
  }

  for (const required of ["version", "target", "kind", "cases"]) {
    if (!(required in data)) {
      throw new SpecError(`${path}: missing required field '${required}'`);
    }
  }

  const version = data.version;
  if (typeof version !== "number" || version !== 1) {
    throw new SpecError(`${path}: unsupported spec version ${quote(version)}; expected 1`);
  }

  const target = data.target;
  if (typeof target !== "string" || !TARGET_RE.test(target) || target.includes("..")) {
    throw new SpecError(
      `${path}: target must look like 'src/path/module.ts:function', got ${quote(target)}`,
    );
  }

  const kind = data.kind;
  if (kind !== "function") {
    throw new SpecError(`${path}: unsupported kind ${quote(kind)}; expected 'function'`);
  }

  const rawCases = data.cases;
  if (!Array.isArray(rawCases) || rawCases.length === 0) {
    throw new SpecError(`${path}: cases must be a non-empty list`);
  }

  const seen = new Set<string>();
  const cases = rawCases.map((rawCase, index) => parseCase(rawCase, index, path, seen));

  const invariants = parseInvariants(data.invariants, path);

  return {
    path,
    version: 1,
    target,
    kind: "function",
    cases,
    invariants,
  };
}

function parseCase(raw: unknown, index: number, path: string, seen: Set<string>): SpecCase {
  const where = `${path}: cases[${index}]`;
  if (!isMapping(raw)) {
    throw new SpecError(`${where}: each case must be a mapping`);
  }

  const unknown = Object.keys(raw)
    .filter((key) => !CASE_KEYS.has(key))
    .sort();
  if (unknown.length > 0) {
    throw new SpecError(`${where}: unknown field(s): ${unknown.join(", ")}`);
  }

  const rawName = raw.name;
  if (typeof rawName !== "string" || !rawName.trim()) {
    throw new SpecError(`${where}: case name must be a non-empty string`);
  }
  const name = rawName.trim();
  if (seen.has(name)) {
    throw new SpecError(`${where}: duplicate case name '${name}'`);
  }
  seen.add(name);

  const args = raw.args !== undefined ? raw.args : [];
  if (!Array.isArray(args)) {
    throw new SpecError(`${where} (${name}): args must be a list`);
  }

  const kwargs = raw.kwargs !== undefined ? raw.kwargs : {};
  if (!isMapping(kwargs)) {
    throw new SpecError(`${where} (${name}): kwargs must be a mapping of string keys`);
  }

  const hasExpect = "expect" in raw;
  const hasRaises = "raises" in raw;
  if (hasExpect === hasRaises) {
    throw new SpecError(`${where} (${name}): exactly one of 'expect' or 'raises' is required`);
  }

  let raises: string | null = null;
  if (hasRaises) {
    const rawRaises = raw.raises;
    if (typeof rawRaises !== "string" || !isValidRaises(rawRaises)) {
      throw new SpecError(
        `${where} (${name}): raises must name an error type (and optional message), got ${quote(rawRaises)}`,
      );
    }
    raises = rawRaises;
  }

  return {
    name,
    args,
    kwargs,
    expect: raw.expect,
    raises,
  };
}

function isValidRaises(raw: string): boolean {
  const colon = raw.indexOf(":");
  const name = colon === -1 ? raw : raw.slice(0, colon);
  if (!RAISES_NAME_RE.test(name)) return false;
  if (colon !== -1 && raw.slice(colon + 1).trim().length === 0) return false;
  return true;
}

function parseInvariants(raw: unknown, path: string): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new SpecError(`${path}: invariants must be a list of names`);
  }
  const known = Object.keys(INVARIANTS).sort().join(", ");
  const result: string[] = [];
  for (const name of raw) {
    if (typeof name !== "string" || !(name in INVARIANTS)) {
      throw new SpecError(`${path}: unknown invariant ${quote(name)}; known invariants: ${known}`);
    }
    if (!result.includes(name)) result.push(name);
  }
  return result;
}
