import { refreshAccessToken } from "../api/http";

export const AUTH_BOOTSTRAP_TIMEOUT_MS = 10_000;

type BootstrapOptions = {
  refresh?: () => Promise<unknown>;
  timeoutMs?: number;
};

/**
 * Restore the memory-only access token before the first render.
 *
 * Never waits forever: if the refresh request hangs (or a stale cross-tab lock
 * never releases), render proceeds without a token and the route guard sends
 * the user to login instead of leaving a blank page.
 */
export function bootstrapSession(
  { isInstitutionalHost }: { isInstitutionalHost: boolean },
  { refresh = refreshAccessToken, timeoutMs = AUTH_BOOTSTRAP_TIMEOUT_MS }: BootstrapOptions = {},
): Promise<void> {
  if (isInstitutionalHost) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, timeoutMs);
    const finish = () => {
      clearTimeout(timer);
      resolve();
    };
    refresh().then(finish, finish);
  });
}
