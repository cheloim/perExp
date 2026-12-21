/** Resolve spec targets and execute their cases and invariants. */

import { expect } from "vitest";

import { INVARIANTS, type SpecTarget } from "./invariants.ts";
import {
  SpecError,
  splitRaises,
  TargetResolutionError,
  type Spec,
  type SpecCase,
} from "./models.ts";

export type ModuleLoader = (modulePath: string) => Promise<Record<string, unknown>>;

export interface Outcome {
  value: unknown;
  exception: unknown;
  threw: boolean;
}

function clone<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return value;
  }
}

export function splitTarget(target: string): {
  modulePath: string;
  attributePath: string[];
} {
  const colon = target.indexOf(":");
  if (colon <= 0 || colon === target.length - 1) {
    throw new TargetResolutionError(
      `invalid target '${target}'; expected 'src/path/module.ts:function'`,
    );
  }
  const modulePath = target.slice(0, colon);
  const attributePath = target.slice(colon + 1).split(".");
  if (attributePath.some((part) => !part)) {
    throw new TargetResolutionError(`invalid target '${target}'; empty attribute segment`);
  }
  return { modulePath, attributePath };
}

export async function resolveTarget(target: string, loadModule: ModuleLoader): Promise<SpecTarget> {
  const { modulePath, attributePath } = splitTarget(target);

  let module: Record<string, unknown>;
  try {
    module = await loadModule(modulePath);
  } catch (error) {
    if (error instanceof SpecError) throw error;
    throw new TargetResolutionError(
      `target '${target}': cannot import module '${modulePath}': ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }

  let current: unknown = module;
  const traversed: string[] = [];
  for (const attribute of attributePath) {
    traversed.push(attribute);
    if (
      current === null ||
      current === undefined ||
      (typeof current !== "object" && typeof current !== "function") ||
      !(attribute in (current as object))
    ) {
      throw new TargetResolutionError(
        `target '${target}': module '${modulePath}' has no attribute '${traversed.join(".")}'`,
      );
    }
    current = (current as Record<string, unknown>)[attribute];
  }

  if (typeof current !== "function") {
    throw new TargetResolutionError(
      `target '${target}': attribute '${attributePath.join(".")}' is not callable`,
    );
  }
  return current as SpecTarget;
}

export function invokeTarget(target: SpecTarget, specCase: SpecCase): Outcome {
  const callArgs = clone(specCase.args);
  if (Object.keys(specCase.kwargs).length > 0) {
    callArgs.push(clone(specCase.kwargs));
  }
  try {
    return {
      value: target(...callArgs),
      exception: null,
      threw: false,
    };
  } catch (exception) {
    return { value: undefined, exception, threw: true };
  }
}

function errorName(exception: unknown): string {
  if (exception instanceof Error) return exception.constructor.name;
  return typeof exception;
}

function errorMessage(exception: unknown): string {
  if (exception instanceof Error) return exception.message;
  return String(exception);
}

export async function runCase(
  spec: Spec,
  specCase: SpecCase,
  loadModule: ModuleLoader,
): Promise<unknown> {
  const target = await resolveTarget(spec.target, loadModule);
  const fileName = spec.path.split(/[\\/]/).pop() ?? spec.path;
  const label = `${fileName}::${specCase.name}`;
  const outcome = invokeTarget(target, specCase);

  if (specCase.raises !== null) {
    const expected = splitRaises(specCase.raises);
    if (!outcome.threw) {
      throw new Error(
        `${label}: expected ${specCase.raises} but returned ${JSON.stringify(outcome.value)}`,
      );
    }
    expect(errorName(outcome.exception)).toBe(expected.name);
    if (expected.message !== undefined) {
      expect(errorMessage(outcome.exception)).toBe(expected.message);
    }
  } else {
    if (outcome.threw) {
      throw new Error(
        `${label}: raised ${errorName(outcome.exception)}: ${errorMessage(outcome.exception)}`,
      );
    }
    expect(outcome.value).toEqual(specCase.expect);
  }

  for (const invariantName of spec.invariants) {
    const invariant = INVARIANTS[invariantName];
    if (!invariant) {
      throw new SpecError(`${label}: unknown invariant '${invariantName}'`);
    }
    invariant.check(target, specCase, label);
  }

  return outcome.value;
}
