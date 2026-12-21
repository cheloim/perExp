/** Execute the declarative frontend domain specs as individual Vitest cases. */

import { readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

import { describe, it } from "vitest";

import { loadSpec } from "./loader.ts";
import { SpecError, TargetResolutionError, type Spec } from "./models.ts";
import { runCase } from "./runner.ts";

const FRONTEND_ROOT = process.cwd();
const SPEC_DIR = resolve(FRONTEND_ROOT, "specs");

interface SpecEntry {
  path: string;
  relPath: string;
  spec: Spec | null;
  error?: string;
}

function findSpecFiles(dir: string): string[] {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return [];
  }
  const files: string[] = [];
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

function collectSpecs(): SpecEntry[] {
  return findSpecFiles(SPEC_DIR).map((path) => {
    const relPath = relative(FRONTEND_ROOT, path);
    try {
      return { path, relPath, spec: loadSpec(path) };
    } catch (error) {
      if (error instanceof SpecError) {
        return { path, relPath, spec: null, error: error.message };
      }
      throw error;
    }
  });
}

const moduleLoaders = import.meta.glob("/src/**/*.{ts,tsx}") as Record<
  string,
  () => Promise<unknown>
>;

async function loadModule(modulePath: string): Promise<Record<string, unknown>> {
  const key = `/${modulePath.replace(/^\/+/, "")}`;
  const loader = moduleLoaders[key];
  if (!loader) {
    throw new TargetResolutionError(`cannot import module '${modulePath}'`);
  }
  return (await loader()) as Record<string, unknown>;
}

const entries = collectSpecs();

describe("domain specs", () => {
  if (entries.length === 0) {
    it("discovers specs", () => {
      throw new Error(`no domain specs found under ${SPEC_DIR}`);
    });
    return;
  }

  for (const entry of entries) {
    if (entry.spec === null) {
      it(`${entry.relPath}::invalid-spec`, () => {
        throw new SpecError(`${entry.relPath}: invalid spec: ${entry.error}`);
      });
      continue;
    }

    const spec = entry.spec;
    const attr = spec.target.slice(spec.target.indexOf(":") + 1);
    describe(`${entry.relPath}::${attr}`, () => {
      for (const specCase of spec.cases) {
        it(specCase.name, async () => {
          await runCase(spec, specCase, loadModule);
        });
      }
    });
  }
});
