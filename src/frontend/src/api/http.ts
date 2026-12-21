import axios, { type InternalAxiosRequestConfig } from "axios";
import {
  clearAssistantStorage,
  setThreadPersistenceEnabled,
} from "../components/assistant/storage";
import type { AuthToken } from "../types";

// Token storage: the access JWT lives in localStorage so a reload keeps the
// session; the 30-day refresh token lives in an httpOnly cookie the JS never
// reads. The access token is short-lived and rotated transparently.
const TOKEN_KEY = "auth_token";

let inMemoryAuthToken: string | null = null;
// Short-lived proof for destructive admin actions. Memory only: it must not
// survive a reload or be readable by another tab.
let adminStepUpToken: string | null = null;

export const getStoredToken = () => inMemoryAuthToken || localStorage.getItem(TOKEN_KEY);
export const storeToken = (token: string) => {
  inMemoryAuthToken = token;
  // Accepted tradeoff (same behavior as the legacy client.ts): the short-lived
  // access JWT survives reloads here; the refresh token stays in an httpOnly
  // cookie the JS never reads.
  // codeql[js/clear-text-storage-of-sensitive-data]
  localStorage.setItem(TOKEN_KEY, token);
};
export const clearToken = () => {
  inMemoryAuthToken = null;
  adminStepUpToken = null;
  localStorage.removeItem(TOKEN_KEY);
  // The assistant thread contains amounts and categories. Logout, and the
  // 401 interceptor that calls this on expiry, must not leave it behind. Reset
  // the opt-in too: the next user on this device starts in memory.
  setThreadPersistenceEnabled(false);
  clearAssistantStorage();
};

/** Fired after a silent refresh so long-lived transports (SSE) can reconnect. */
export const AUTH_TOKEN_REFRESHED_EVENT = "auth-token-refreshed";

export const api = axios.create({ baseURL: "/api" });

// Separate instance: the refresh endpoint must not run the 401 interceptor
// below, or an expired session would recurse into itself.
const refreshClient = axios.create({ baseURL: "/api", withCredentials: true });

/** `exp` in milliseconds, or null when the token is absent/malformed. */
export function tokenExpiresAt(token = getStoredToken()): number | null {
  if (!token) return null;
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=")));
    return typeof json.exp === "number" ? json.exp * 1000 : null;
  } catch {
    return null;
  }
}

export function isAccessTokenExpiring(withinSeconds = 120): boolean {
  const expiresAt = tokenExpiresAt();
  // Unknown expiry: let the 401 path decide instead of refreshing blindly.
  if (expiresAt === null) return false;
  return expiresAt - Date.now() <= withinSeconds * 1000;
}

let refreshPromise: Promise<string | null> | null = null;

type LockManagerLike = {
  request: <T>(name: string, callback: () => Promise<T>) => Promise<T>;
};

/**
 * Serialize rotations across tabs, not just within one.
 *
 * Each tab has its own single-flight promise but they share one cookie. Without
 * the lock, two tabs refreshing at the same minute would present the same
 * token; the second would look like a replay and revoke the family.
 */
function withCrossTabLock<T>(run: () => Promise<T>): Promise<T> {
  const locks = (navigator as unknown as { locks?: LockManagerLike }).locks;
  if (!locks) return run();
  return locks.request("oikonomia-auth-refresh", run);
}

/**
 * Exchange the refresh cookie for a new access token.
 *
 * Single-flight: parallel 401s (a dashboard fires a dozen requests) share one
 * rotation, otherwise the second call would present an already-rotated token
 * and the backend would revoke the whole family as suspected theft.
 */
export function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = withCrossTabLock(() => refreshClient.post<AuthToken>("/auth/refresh"))
    .then(({ data }) => {
      if (!data?.access_token) return null;
      storeToken(data.access_token);
      window.dispatchEvent(new CustomEvent(AUTH_TOKEN_REFRESHED_EVENT));
      return data.access_token;
    })
    .catch(() => null)
    .finally(() => {
      refreshPromise = null;
    });
  return refreshPromise;
}

/** Revoke this device's refresh token, then forget the local access token. */
export async function logoutSession(): Promise<void> {
  try {
    await refreshClient.post("/auth/logout");
  } catch {
    /* best effort: the local token must go regardless */
  }
  clearToken();
}

/** Invalidate every device session, then forget the local access token. */
export async function logoutAllDevices(): Promise<void> {
  try {
    await api.post("/auth/logout-all");
  } finally {
    clearToken();
  }
}

type RetryableConfig = InternalAxiosRequestConfig & { _retried?: boolean };

/** Login is a 401 too: never try to refresh it, or the loop is endless. */
const AUTH_ENDPOINT =
  /\/auth\/(login|login\/mfa|register|refresh|logout|forgot-password|reset-password|force-change-password|verify-email)/;
api.interceptors.request.use((config) => {
  const token = getStoredToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  // Impersonation token for admin sessions
  const impToken = sessionStorage.getItem("impersonation_token");
  if (impToken) config.headers["X-ImpersonationToken"] = impToken;
  if (adminStepUpToken && config.url?.startsWith("/admin/") && config.url !== "/admin/step-up") {
    config.headers["X-Step-Up-Token"] = adminStepUpToken;
  }
  return config;
});

api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const status = error.response?.status;
    const config = error.config as RetryableConfig | undefined;

    // Don't redirect if on admin page — let ReAuthModal handle it. Its 401 is
    // a prompt for a fresh login, not an expired session to refresh silently.
    const isAdminPage = window.location.pathname.startsWith("/x/");

    if (
      status === 401 &&
      config &&
      !config._retried &&
      !isAdminPage &&
      !AUTH_ENDPOINT.test(config.url ?? "")
    ) {
      config._retried = true;
      const token = await refreshAccessToken();
      if (token) {
        // The request interceptor overwrites Authorization from the store.
        return api(config);
      }
    }

    if (status === 401) {
      if (isAdminPage) {
        window.dispatchEvent(new CustomEvent("admin-reauth-required"));
        return Promise.reject(error);
      }
      clearToken();
      const detail = error.response?.data?.detail;
      const msg =
        typeof detail === "string" ? detail : "Tu sesión expiró. Iniciá sesión nuevamente.";
      sessionStorage.setItem("auth_error", msg);
      window.location.href = "/login";
    }
    return Promise.reject(error);
  },
);

/**
 * Refresh shortly before the access token expires.
 *
 * The 401 retry covers API calls, but an idle tab with an open SSE stream
 * would otherwise reconnect with a dead token. Runs while MainLayout is
 * mounted; the visibility check catches timers throttled in the background.
 */
export function startTokenRefreshLoop(intervalMs = 60_000): () => void {
  let lastFailure = 0;
  const check = () => {
    if (!isAccessTokenExpiring(10 * 60)) return;
    // A dead refresh cookie would otherwise retry every minute forever.
    if (Date.now() - lastFailure < 5 * 60_000) return;
    void refreshAccessToken().then((token) => {
      if (!token) lastFailure = Date.now();
    });
  };
  check();
  const id = window.setInterval(check, intervalMs);
  const onVisible = () => {
    if (document.visibilityState === "visible") check();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

/** Store (or clear) the in-memory step-up token for destructive admin actions. */
export const setAdminStepUpToken = (token: string | null) => {
  adminStepUpToken = token;
};
