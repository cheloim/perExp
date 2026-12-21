/** Data model for declarative frontend domain specs. */

export class SpecError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SpecError";
  }
}

export class TargetResolutionError extends SpecError {
  constructor(message: string) {
    super(message);
    this.name = "TargetResolutionError";
  }
}

export interface SpecCase {
  name: string;
  args: unknown[];
  kwargs: Record<string, unknown>;
  expect: unknown;
  raises: string | null;
}

export interface Spec {
  path: string;
  version: 1;
  target: string;
  kind: "function";
  cases: SpecCase[];
  invariants: string[];
}

export interface RaisesExpectation {
  name: string;
  message?: string;
}

/** Split `ErrorName` / `ErrorName: message` into the type and optional message. */
export function splitRaises(raw: string): RaisesExpectation {
  const colon = raw.indexOf(":");
  if (colon === -1) return { name: raw };
  return {
    name: raw.slice(0, colon),
    message: raw.slice(colon + 1).trimStart(),
  };
}
