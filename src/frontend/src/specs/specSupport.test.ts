import { describe, expect, it } from "vitest";

import { parseSpecText } from "./loader.ts";
import { SpecError, TargetResolutionError, type Spec, type SpecCase } from "./models.ts";
import { runCase, resolveTarget, type ModuleLoader } from "./runner.ts";

function specWithCase(target: string, specCase: SpecCase, invariants: string[] = []): Spec {
  return {
    path: "fake.spec.yaml",
    version: 1,
    target,
    kind: "function",
    cases: [specCase],
    invariants,
  };
}

const fakeLoader: ModuleLoader = async () => ({
  add: (left: number, options?: { right?: number }) => left + (options?.right ?? 0),
  reject: (value: number) => {
    if (value < 0) throw new RangeError("negative");
    return value;
  },
});

describe("domain spec loader", () => {
  it("parses args, kwargs, vars, expect and custom !undefined values", () => {
    const spec = parseSpecText(
      `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      invariants: [deterministic]
      cases:
        - name: "adds positional and keyword args"
          args: [2]
          kwargs: { right: 3 }
          expect: 5
        - name: "represents undefined explicitly"
          args: [null]
          expect: !undefined
      `,
      "fake.spec.yaml",
    );

    expect(spec.cases).toHaveLength(2);
    expect(spec.cases[0]).toMatchObject({ args: [2], kwargs: { right: 3 }, expect: 5 });
    expect(spec.cases[1].expect).toBeUndefined();
    expect(spec.invariants).toEqual(["deterministic"]);
  });

  it("rejects unknown fields at the top level and in cases", () => {
    const topLevel = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "case"
          args: [1]
          expect: 1
      extra: true
    `;
    expect(() => parseSpecText(topLevel, "bad.spec.yaml")).toThrowError(
      /unknown top-level field\(s\): extra/,
    );

    const caseLevel = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "case"
          args: [1]
          expect: 1
          timeout: 5
    `;
    expect(() => parseSpecText(caseLevel, "bad.spec.yaml")).toThrowError(
      /unknown field\(s\): timeout/,
    );
  });

  it("rejects a case without exactly one of expect or raises", () => {
    const neither = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "incomplete"
          args: [1]
    `;
    expect(() => parseSpecText(neither, "bad.spec.yaml")).toThrowError(
      /exactly one of 'expect' or 'raises'/,
    );

    const both = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "ambiguous"
          expect: 1
          raises: TypeError
    `;
    expect(() => parseSpecText(both, "bad.spec.yaml")).toThrowError(
      /exactly one of 'expect' or 'raises'/,
    );
  });

  it("rejects duplicate case names and unknown invariants", () => {
    const duplicate = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "same"
          expect: 1
        - name: "same"
          expect: 2
    `;
    expect(() => parseSpecText(duplicate, "bad.spec.yaml")).toThrowError(/duplicate case name/);

    const invariant = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      invariants: [teleportation]
      cases:
        - name: "case"
          expect: 1
    `;
    expect(() => parseSpecText(invariant, "bad.spec.yaml")).toThrowError(
      /unknown invariant "teleportation".*deterministic/,
    );
  });

  it("rejects malformed raises and targets", () => {
    const badRaises = `
      version: 1
      target: src/utils/money.ts:formatMoney
      kind: function
      cases:
        - name: "case"
          raises: "TypeError: "
    `;
    expect(() => parseSpecText(badRaises, "bad.spec.yaml")).toThrowError(/raises must name/);

    const badTarget = `
      version: 1
      target: "../money.ts:formatMoney"
      kind: function
      cases:
        - name: "case"
          expect: 1
    `;
    expect(() => parseSpecText(badTarget, "bad.spec.yaml")).toThrowError(/target must look like/);
  });
});

describe("domain spec runner", () => {
  it("runs cases with positional and keyword args plus the deterministic invariant", async () => {
    const spec = specWithCase(
      "src/fake.ts:add",
      { name: "adds", args: [2], kwargs: { right: 3 }, expect: 5, raises: null },
      ["deterministic"],
    );
    await expect(runCase(spec, spec.cases[0], fakeLoader)).resolves.toBe(5);
  });

  it("matches raises by error name and optional message", async () => {
    const byName = specWithCase("src/fake.ts:reject", {
      name: "rejects negative input",
      args: [-1],
      kwargs: {},
      expect: undefined,
      raises: "RangeError",
    });
    await expect(runCase(byName, byName.cases[0], fakeLoader)).resolves.toBeUndefined();

    const withMessage = specWithCase("src/fake.ts:reject", {
      name: "rejects with the exact message",
      args: [-1],
      kwargs: {},
      expect: undefined,
      raises: "RangeError: negative",
    });
    await expect(runCase(withMessage, withMessage.cases[0], fakeLoader)).resolves.toBeUndefined();

    const wrongMessage = specWithCase("src/fake.ts:reject", {
      name: "rejects with a different message",
      args: [-1],
      kwargs: {},
      expect: undefined,
      raises: "RangeError: other",
    });
    await expect(runCase(wrongMessage, wrongMessage.cases[0], fakeLoader)).rejects.toThrow();
  });

  it("reports missing modules and attributes clearly", async () => {
    const missingModule: ModuleLoader = async () => {
      throw new Error("boom");
    };
    await expect(resolveTarget("src/missing.ts:run", missingModule)).rejects.toThrow(
      TargetResolutionError,
    );
    await expect(resolveTarget("src/missing.ts:run", missingModule)).rejects.toThrow(
      /cannot import module/,
    );

    await expect(resolveTarget("src/fake.ts:missing", fakeLoader)).rejects.toThrow(
      /has no attribute 'missing'/,
    );
    await expect(resolveTarget("src/fake.ts:reject", fakeLoader)).resolves.toBeTypeOf("function");
  });

  it("throws SpecError for a bad target string", async () => {
    await expect(resolveTarget("nocolon", fakeLoader)).rejects.toThrow(SpecError);
  });
});
