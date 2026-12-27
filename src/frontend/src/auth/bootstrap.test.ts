import { afterEach, describe, expect, it, vi } from "vitest";
import { AUTH_BOOTSTRAP_TIMEOUT_MS, bootstrapSession } from "./bootstrap";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("bootstrapSession", () => {
  it("skips the refresh on the institutional host", async () => {
    const refresh = vi.fn(async () => "token");

    await bootstrapSession({ isInstitutionalHost: true }, { refresh });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("waits for the refresh to settle", async () => {
    const refresh = vi.fn(async () => "token");

    await bootstrapSession({ isInstitutionalHost: false }, { refresh });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("proceeds after the timeout when the refresh never settles", async () => {
    vi.useFakeTimers();
    const never = new Promise<null>(() => {});
    const pending = bootstrapSession({ isInstitutionalHost: false }, { refresh: () => never });
    let settled = false;
    void pending.then(() => {
      settled = true;
    });

    await vi.advanceTimersByTimeAsync(AUTH_BOOTSTRAP_TIMEOUT_MS - 1);
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await expect(pending).resolves.toBeUndefined();
  });
});
