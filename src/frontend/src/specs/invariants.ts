/** Validated catalog of reusable spec invariants. */

import { isDeepStrictEqual } from "node:util";

import type { SpecCase } from "./models.ts";

export type SpecTarget = (...args: unknown[]) => unknown;

export interface Invariant {
  name: string;
  description: string;
  check: (target: SpecTarget, specCase: SpecCase, label: string) => void;
}

function clone<T>(value: T): T {
  try {
    return structuredClone(value);
  } catch {
    return value;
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

function callTarget(target: SpecTarget, specCase: SpecCase): unknown {
  const callArgs = clone(specCase.args);
  if (Object.keys(specCase.kwargs).length > 0) {
    callArgs.push(clone(specCase.kwargs));
  }
  return target(...callArgs);
}

function capture(target: SpecTarget, specCase: SpecCase): unknown {
  try {
    return { ok: true, value: callTarget(target, specCase) };
  } catch (exception) {
    return { ok: false, error: errorName(exception), message: errorMessage(exception) };
  }
}

function checkDeterministic(target: SpecTarget, specCase: SpecCase, label: string): void {
  const first = capture(target, specCase);
  const second = capture(target, specCase);
  if (!isDeepStrictEqual(first, second)) {
    throw new Error(
      `${label}: deterministic invariant failed: two calls produced different outcomes ` +
        `(${JSON.stringify(first)} vs ${JSON.stringify(second)})`,
    );
  }
}

export const INVARIANTS: Record<string, Invariant> = {
  deterministic: {
    name: "deterministic",
    description:
      "Calling the target twice with the same inputs returns equal values, " +
      "or throws the same error type and message.",
    check: checkDeterministic,
  },
};
