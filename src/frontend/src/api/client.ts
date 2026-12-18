import axios, { type InternalAxiosRequestConfig } from "axios";
import {
  clearAssistantStorage,
  setThreadPersistenceEnabled,
} from "../components/assistant/storage";
import type { MonthlyReportData } from "../types/reports";
import type {
  Account,
  Budget,
  BudgetGroup,
  BudgetEvent,
  BudgetOverviewResponse,
  BudgetPlanUpdatePayload,
  BudgetSavingsAssignment,
  BudgetSavingsAssignmentInput,
  BudgetSummaryResponse,
  BudgetSuggestion,
  Card,
  AuthToken,
  User,
  Category,
  CategorySuggestion,
  Expense,
  ExpenseCreate,
  DashboardSummary,
  InstallmentGroup,
  SmartImportRow,
  AnalysisHistory,
  AITrendsResponse,
  Investment,
  InvestmentCreate,
  TopMerchant,
  FamilyGroup,
  ScheduledExpense,
  ImportJob,
  CardsMapping,
  Tag,
  TagSummary,
  CategorizationReviewDetail,
  CategorizationReviewsResponse,
  BulkAcceptResult,
  ReviewFilters,
  TranscriptionResponse,
  ExpenseImageResponse,
} from "../types";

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

export const transcribeAudio = (
  file: Blob,
  durationSeconds: number,
  signal?: AbortSignal,
): Promise<TranscriptionResponse> => {
  const form = new FormData();
  form.append("file", file, "voice-input");
  form.append("duration_seconds", String(durationSeconds));
  return api
    .post<TranscriptionResponse>("/capture/transcribe", form, { signal })
    .then((response) => response.data);
};

export const extractExpenseFromImage = (
  file: File,
  hint?: string,
  signal?: AbortSignal,
): Promise<ExpenseImageResponse> => {
  const form = new FormData();
  form.append("file", file);
  if (hint) form.append("hint", hint);
  return api
    .post<ExpenseImageResponse>("/capture/expense-image", form, { signal })
    .then((response) => response.data);
};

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

// Auth
export const login = (email: string, password: string) =>
  api.post<AuthToken>("/auth/login", { email, password }).then((r) => r.data);

export const register = (full_name: string, email: string, password: string) =>
  api.post<AuthToken>("/auth/register", { full_name, email, password }).then((r) => r.data);

export const oauthCallback = (provider: string, code: string) =>
  api.post<AuthToken>("/auth/oauth/callback", { provider, code }).then((r) => r.data);

export const telegramWebAppLogin = (initData: string) =>
  api.post<AuthToken>("/auth/telegram/webapp", { init_data: initData }).then((r) => r.data);

export const telegramWidgetLogin = (data: {
  id: number;
  first_name: string;
  last_name?: string;
  username?: string;
  photo_url?: string;
  auth_date: string;
  hash: string;
}) => api.post<AuthToken>("/auth/telegram/login-widget", data).then((r) => r.data);

export const createTelegramOidcState = () =>
  api.get<{ state: string }>("/auth/telegram/state").then((r) => r.data.state);

export const exchangeTelegramOidcCode = (code: string) =>
  api.post<AuthToken>("/auth/telegram/exchange", { code }).then((r) => r.data);

export const telegramOidcLogin = (code: string, redirectUri: string) =>
  api
    .post<AuthToken>("/auth/telegram/oidc", { code, redirect_uri: redirectUri })
    .then((r) => r.data);

export const telegramOidcLink = (code: string, redirectUri: string) =>
  api.post("/auth/telegram/link", { code, redirect_uri: redirectUri }).then((r) => r.data);

export const telegramWebAppLink = (initData: string) =>
  api.post("/auth/telegram/link-webapp", { init_data: initData }).then((r) => r.data);

export const getTelegramDeepLink = () =>
  api
    .get<{
      deep_link: string;
      telegram_key: string;
      expires_in_seconds: number;
    }>("/auth/me/telegram-deep-link")
    .then((r) => r.data);

export const getMe = () => api.get<User>("/auth/me").then((r) => r.data);

export const markOnboardingCompleted = () =>
  api.put<User>("/auth/me/onboarding").then((r) => r.data);

export const dismissWhatsNew = (version: string) =>
  api.put<User>("/auth/me/whats-new-dismiss", { version }).then((r) => r.data);

export const changePassword = (current_password: string, new_password: string) =>
  api.put("/auth/password", { current_password, new_password });

export const deleteMyAccount = (current_password: string) =>
  api.delete("/auth/me", { data: { current_password } });

export const forgotPassword = (email: string) =>
  api.post("/auth/forgot-password", { email }).then((r) => r.data);

export const resetPassword = (token: string, new_password: string) =>
  api.post("/auth/reset-password", { token, new_password }).then((r) => r.data);

export const forceChangePassword = (token: string, new_password: string) =>
  api.post<AuthToken>("/auth/force-change-password", { token, new_password }).then((r) => r.data);

export const getTelegramKey = () =>
  api.get<{ telegram_key: string }>("/auth/me/telegram-key").then((r) => r.data);
export const getTelegramStatus = () =>
  api.get<{ connected: boolean }>("/auth/me/telegram-status").then((r) => r.data);
export const regenerateTelegramKey = () =>
  api.post<{ telegram_key: string }>("/auth/me/telegram-key/regenerate").then((r) => r.data);

// MFA
export const getMfaStatus = () => api.get<{ enabled: boolean }>("/mfa/status").then((r) => r.data);

export const setupMfa = () =>
  api.post<{ secret: string; qr_code: string }>("/mfa/setup").then((r) => r.data);

export const verifyMfa = (code: string) => api.post("/mfa/verify", { code }).then((r) => r.data);

export const disableMfa = (code: string) => api.post("/mfa/disable", { code }).then((r) => r.data);

export const loginMfa = (token: string, code: string) =>
  api.post<AuthToken>("/auth/login/mfa", { token, code }).then((r) => r.data);

// Categories
export const getCategories = () => api.get<Category[]>("/categories").then((r) => r.data);

export const createCategory = (data: Omit<Category, "id">) =>
  api.post<Category>("/categories", data).then((r) => r.data);

export const updateCategory = (id: number, data: Omit<Category, "id">) =>
  api.put<Category>(`/categories/${id}`, data).then((r) => r.data);

export const deleteCategory = (id: number) => api.delete(`/categories/${id}`).then((r) => r.data);

export const suggestCategory = (data: { description: string; amount?: number }) =>
  api.post<CategorySuggestion | null>("/categories/suggest", data).then((r) => r.data);

export const getTags = (): Promise<Tag[]> => api.get("/tags").then((r) => r.data);

export const createTag = (payload: {
  name: string;
  color?: string;
  card_id?: number;
  account_id?: number;
  group_name?: string;
}): Promise<Tag> => api.post("/tags", payload).then((r) => r.data);

export const deleteTag = (id: number): Promise<void> =>
  api.delete(`/tags/${id}`).then((r) => r.data);

export const updateTag = (
  id: number,
  payload: {
    name?: string;
    color?: string;
    group_name?: string;
    card_id?: number | null;
    account_id?: number | null;
  },
): Promise<Tag> => api.put(`/tags/${id}`, payload).then((r) => r.data);

export const bulkUpdateTags = (payload: {
  ids: number[];
  tag_ids: number[];
  mode?: string;
}): Promise<{ updated: number }> => api.post("/expenses/bulk-tags", payload).then((r) => r.data);

// Suggestions (AI auto-categorization)
export interface SuggestionItem {
  id: number;
  expense_id: number;
  description: string;
  amount: number;
  date: string;
  suggested_category_id: number;
  category_name: string;
  parent_name?: string | null;
  confidence: number;
  status: string;
  source: string;
}

export const getSuggestions = (status: string = "pending") =>
  api.get<SuggestionItem[]>("/suggestions", { params: { status } }).then((r) => r.data);

export const approveSuggestion = (id: number) =>
  api.post(`/suggestions/${id}/approve`).then((r) => r.data);

export const rejectSuggestion = (id: number) =>
  api.post(`/suggestions/${id}/reject`).then((r) => r.data);

export const approveAllSuggestions = (minConfidence: number = 0.7) =>
  api
    .post("/suggestions/approve-all", null, { params: { min_confidence: minConfidence } })
    .then((r) => r.data);

export const discardAllSuggestions = () => api.post("/suggestions/discard-all").then((r) => r.data);

// Recurring Expenses
export interface RecurringExpense {
  id: number;
  merchant_key: string;
  description: string;
  amount: number;
  currency: string;
  category_id?: number | null;
  card_id?: number | null;
  account_id?: number | null;
  frequency: string;
  next_charge_date?: string | null;
  alert_days_before: number;
  is_active: boolean;
  source: string;
  last_seen_at?: string | null;
  created_at: string;
}

export const getRecurringExpenses = (status: string = "active") =>
  api.get<RecurringExpense[]>("/recurring", { params: { status } }).then((r) => r.data);

export const getAutoDetectedRecurring = () =>
  api.get<RecurringExpense[]>("/recurring/auto-detected").then((r) => r.data);

export const updateRecurringExpense = (
  id: number,
  data: {
    amount?: number;
    frequency?: string;
    next_charge_date?: string;
    alert_days_before?: number;
    is_active?: boolean;
    category_id?: number;
  },
) => api.put<RecurringExpense>(`/recurring/${id}`, data).then((r) => r.data);

export const confirmRecurringExpense = (
  id: number,
  data?: {
    amount?: number;
    frequency?: string;
    next_charge_date?: string;
    alert_days_before?: number;
    is_active?: boolean;
    category_id?: number;
  },
) => api.post<RecurringExpense>(`/recurring/${id}/confirm`, data || {}).then((r) => r.data);

export const pauseRecurringExpense = (id: number) =>
  api.post(`/recurring/${id}/pause`).then((r) => r.data);

export const deleteRecurringExpense = (id: number) =>
  api.delete(`/recurring/${id}`).then((r) => r.data);

export const dismissAutoDetectedBanner = () =>
  api.put("/recurring/dismiss-banner").then((r) => r.data);

// Budgets
export const getBudgets = () => api.get<Budget[]>("/budgets").then((r) => r.data);

export const createBudget = (data: {
  category_id: number;
  amount: number;
  alert_threshold?: number;
  alert_thresholds?: number[];
  rollover?: boolean;
}) => api.post<Budget>("/budgets", data).then((r) => r.data);

export const updateBudget = (
  id: number,
  data: {
    amount?: number;
    alert_threshold?: number;
    alert_thresholds?: number[];
    rollover?: boolean;
    is_active?: boolean;
  },
) => api.put<Budget>(`/budgets/${id}`, data).then((r) => r.data);

export const deleteBudget = (id: number) => api.delete(`/budgets/${id}`).then((r) => r.data);

export const getBudgetSummary = (month?: string) => {
  const params = month ? { month } : {};
  return api.get<BudgetSummaryResponse>("/budgets/summary", { params }).then((r) => r.data);
};

export const getBudgetSuggestions = (month?: string) => {
  const params = month ? { month } : {};
  return api
    .get<{ suggestions: BudgetSuggestion[] }>("/budgets/suggest", { params })
    .then((r) => r.data);
};

// Monthly plan overview and focused editor
export const getBudgetOverview = (month?: string) => {
  const params = month ? { month } : {};
  return api.get<BudgetOverviewResponse>("/budgets/overview", { params }).then((r) => r.data);
};

export const updateBudgetPlan = (data: BudgetPlanUpdatePayload) =>
  api.put<BudgetOverviewResponse>("/budgets/plan", data).then((r) => r.data);

// Manual savings/investment assignments (20% umbrella)
export const createSavingsAssignment = (data: BudgetSavingsAssignmentInput) =>
  api.post<BudgetSavingsAssignment>("/budgets/savings/assignments", data).then((r) => r.data);

export const updateSavingsAssignment = (id: number, data: Partial<BudgetSavingsAssignmentInput>) =>
  api.put<BudgetSavingsAssignment>(`/budgets/savings/assignments/${id}`, data).then((r) => r.data);

export const deleteSavingsAssignment = (id: number) =>
  api.delete(`/budgets/savings/assignments/${id}`).then((r) => r.data);

// Budget Groups (50/30/20)
export const getBudgetGroups = () => api.get<BudgetGroup[]>("/budgets/groups").then((r) => r.data);

export const createBudgetGroup = (data: {
  name: string;
  display_name: string;
  percentage: number;
  amount?: number;
}) => api.post<BudgetGroup>("/budgets/groups", data).then((r) => r.data);

export const updateBudgetGroup = (
  id: number,
  data: { percentage?: number; amount?: number; alert_thresholds?: number[]; is_active?: boolean },
) => api.put<BudgetGroup>(`/budgets/groups/${id}`, data).then((r) => r.data);

export const initBudgetGroups = (monthly_income: number) =>
  api
    .post<BudgetGroup[]>("/budgets/groups/init", null, { params: { monthly_income } })
    .then((r) => r.data);

// Budget Config
export const getBudgetConfig = () =>
  api.get<{ ahorro_enabled: boolean }>("/budgets/config").then((r) => r.data);

// Budget Events
export const getBudgetEvents = () => api.get<BudgetEvent[]>("/budgets/events").then((r) => r.data);

export const createBudgetEvent = (data: {
  name: string;
  start_date: string;
  end_date: string;
  total_amount: number;
  categories?: { category_id: number; amount: number }[];
}) => api.post<BudgetEvent>("/budgets/events", data).then((r) => r.data);

export const updateBudgetEvent = (
  id: number,
  data: { name?: string; total_amount?: number; is_active?: boolean },
) => api.put<BudgetEvent>(`/budgets/events/${id}`, data).then((r) => r.data);

export const deleteBudgetEvent = (id: number) =>
  api.delete(`/budgets/events/${id}`).then((r) => r.data);

// Category Group Assignment
export const updateCategoryGroup = (categoryId: number, groupName: string) =>
  api
    .put(`/budgets/category-group/${categoryId}`, null, {
      params: { group_name: groupName },
    })
    .then((r) => r.data);

export const autoAssignGroups = () =>
  api
    .post<{
      ok: boolean;
      updated: number;
      total: number;
    }>("/budgets/auto-assign-groups")
    .then((r) => r.data);

// Budget Events
export const getEventExpenses = (eventId: number) =>
  api.get(`/budgets/events/${eventId}/expenses`).then((r) => r.data);

export const linkExpensesToEvent = (eventId: number, expenseIds: number[]) =>
  api.post(`/budgets/events/${eventId}/link-expenses`, expenseIds).then((r) => r.data);

// Expenses
export type ExpenseFilterParams = {
  category_id?: number;
  category_ids?: string;
  uncategorized?: boolean;
  month?: string;
  bank?: string;
  person?: string;
  card?: string;
  card_type?: string;
  installment?: boolean;
  account?: string;
  account_id?: number;
  date_from?: string;
  date_to?: string;
  tag_id?: number;
  untagged?: boolean;
  cuenta_id?: number;
  sin_cuenta?: boolean;
  search?: string;
  sort?: "date" | "amount" | "category";
  direction?: "asc" | "desc";
};

export const getExpenses = (params?: ExpenseFilterParams & { limit?: number; offset?: number }) =>
  api.get<Expense[]>("/expenses", { params }).then((r) => r.data);

export const getExpenseStats = (params?: ExpenseFilterParams) =>
  api
    .get<{
      total: number;
      count: number;
      avg: number;
      last_used: string | null;
    }>("/expenses/stats", { params })
    .then((r) => r.data);

export const getUncategorizedCount = () =>
  api.get<{ count: number }>("/expenses/uncategorized-count").then((r) => r.data);

export const createExpense = (data: ExpenseCreate) =>
  api.post<Expense>("/expenses", data).then((r) => r.data);

export const updateExpense = (id: number, data: Partial<ExpenseCreate>) =>
  api.put<Expense>(`/expenses/${id}`, data).then((r) => r.data);

export const deleteExpense = (id: number) => api.delete(`/expenses/${id}`).then((r) => r.data);

export const bulkDeleteExpenses = (ids: number[]) =>
  api.post("/expenses/bulk-delete", { ids }).then((r) => r.data);

// Dashboard
export const getDashboard = (params?: {
  month?: string;
  group_by?: "week" | "month" | "year";
  search?: string;
  person?: string;
  category_id?: number;
  bank?: string;
}) => api.get<DashboardSummary>("/dashboard/summary", { params }).then((r) => r.data);

export const getMonthlyReport = (params?: { month?: string }) =>
  api
    .get<{
      month: string;
      total_expenses: number;
      total_income: number;
      savings_rate: number;
      expense_count: number;
      top_categories: {
        total: number;
        count: number;
        name: string;
        color: string;
      }[];
      previous_total: number;
      previous_income: number;
      mom_change: number;
      is_current_month?: boolean;
      mtd_cutoff_day?: number | null;
      previous_mtd_total?: number;
      previous_mtd_income?: number;
      mtd_change?: number;
      projected_total?: number | null;
      trend_history: { month: string; expenses: number; income: number }[];
      analysis: {
        summary: string;
        highlights: string[];
        concern: string | null;
        tip: string;
      } | null;
    }>("/dashboard/monthly-report", { params })
    .then((r) => r.data);

export const getMonthlyReports = () =>
  api
    .get<{
      reports: {
        month: string;
        status: "ready" | "pending" | "failed" | "READY" | "PENDING" | "FAILED";
        total_expenses: number | null;
        generated_at: string | null;
        error_message?: string | null;
      }[];
    }>("/dashboard/monthly-reports")
    .then((r) => r.data);

export const generateMonthlyReport = (month: string) =>
  api
    .post<{
      month: string;
      status: string;
    }>(`/dashboard/monthly-reports/generate?month=${month}`)
    .then((r) => r.data);

export const getMonthlyReportDetail = (month: string) =>
  api.get<MonthlyReportData>(`/dashboard/monthly-reports/${month}`).then((r) => r.data);

export const fetchMonthlyReportHtml = async (month: string): Promise<Blob> => {
  const token = getStoredToken();
  const res = await fetch(`/api/dashboard/monthly-reports/${month}/export`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Failed to export report");
  return res.blob();
};

export const downloadMonthlyReportHtml = async (month: string) => {
  const blob = await fetchMonthlyReportHtml(month);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reporte-${month}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
};

export const getInstallmentsDashboard = () =>
  api.get<InstallmentGroup[]>("/dashboard/installments").then((r) => r.data);

export const getInstallmentsMonthlyLoad = () =>
  api
    .get<
      {
        month: string;
        total: number;
        by_currency: Record<string, number>;
        count: number;
        is_past: boolean;
        is_current: boolean;
      }[]
    >("/dashboard/installments/monthly-load")
    .then((r) => r.data);

export const getScheduledSummary = () =>
  api
    .get<{
      installments: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        installment_number: number;
        installment_total: number;
        category_name: string | null;
        category_color: string | null;
        card: string;
        bank: string;
      }[];
      manual: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        category_name: string | null;
        category_color: string | null;
        card: string;
        bank: string;
      }[];
    }>("/dashboard/scheduled-summary")
    .then((r) => r.data);

export const getCreditCardPasivos = () =>
  api
    .get<{
      total_pasivos: number;
      count: number;
      pasivos: {
        id: number;
        description: string;
        amount: number;
        currency: string;
        scheduled_date: string;
        installment_number: number;
        installment_total: number;
        card: string;
        bank: string;
      }[];
    }>("/dashboard/credit-card-pasivos")
    .then((r) => r.data);

export const getScheduledExpenses = async (params?: {
  status?: string;
  installment_group_id?: string;
}): Promise<ScheduledExpense[]> => {
  const { data } = await api.get("/scheduled-expenses", { params });
  return data;
};

export const executeScheduledExpense = async (id: number) => {
  const { data } = await api.post(`/scheduled-expenses/${id}/execute`);
  return data;
};

export const updateScheduledExpense = async (id: number, payload: Partial<ScheduledExpense>) => {
  const { data } = await api.put(`/scheduled-expenses/${id}`, payload);
  return data;
};

export const cancelScheduledExpense = async (id: number) => {
  const { data } = await api.delete(`/scheduled-expenses/${id}`);
  return data;
};

export async function getTagSummary(groups?: string): Promise<TagSummary[]> {
  const { data } = await api.get("/dashboard/tag-summary", {
    params: groups ? { groups } : undefined,
  });
  return data;
}

// Analysis history
export const getAnalysisHistory = () =>
  api.get<AnalysisHistory[]>("/analysis/history").then((r) => r.data);

export const deleteAnalysisHistory = (id: number) =>
  api.delete(`/analysis/history/${id}`).then((r) => r.data);

export async function exportAnalysisImage(text: string, title?: string): Promise<Blob> {
  const { data } = await api.post(
    "/analysis/export/image",
    { text, title },
    { responseType: "blob" },
  );
  return data as Blob;
}

export const sendAnalysisToTelegram = (text: string, title?: string) =>
  api.post<{ sent: boolean }>("/analysis/export/telegram", { text, title }).then((r) => r.data);

export const getDashboardAITrends = (params?: { month?: string }) =>
  api.get<AITrendsResponse>("/dashboard/ai-trends", { params }).then((r) => r.data);

export const getCategoryTrend = (months = 4, anchorMonth?: string, person?: string) =>
  api
    .get<{
      rows: Record<string, number | string>[];
      categories: { name: string; color: string }[];
    }>("/dashboard/category-trend", {
      params: { months, anchor_month: anchorMonth, person },
    })
    .then((r) => r.data);

export const bulkUpdateCategory = (ids: number[], category_id: number | null) =>
  api
    .post<{ updated: number }>("/expenses/bulk-category", { ids, category_id })
    .then((r) => r.data);

export const bulkUpdateFields = (
  ids: number[],
  data: {
    category_id?: number | null;
    card_id?: number | null;
    account_id?: number | null;
  },
) => api.patch<{ updated: number }>("/expenses/bulk-update", { ids, ...data }).then((r) => r.data);

// Investments
export const getInvestments = (broker?: string) =>
  api.get<Investment[]>("/investments", { params: broker ? { broker } : {} }).then((r) => r.data);

export const createInvestment = (data: InvestmentCreate) =>
  api.post<Investment>("/investments", data).then((r) => r.data);

export const updateInvestment = (id: number, data: InvestmentCreate) =>
  api.put<Investment>(`/investments/${id}`, data).then((r) => r.data);

export const updateInvestmentPrice = (id: number, current_price: number | null) =>
  api.patch<Investment>(`/investments/${id}/price`, { current_price }).then((r) => r.data);

export const getInvestmentHistory = (id: number, range: "1d" | "7d" | "30d" = "7d") =>
  api
    .get<{
      ticker: string;
      currency: string;
      current_price: number | null;
      history: { date: string; close: number }[];
    }>(`/investments/${id}/history`, { params: { range } })
    .then((r) => r.data);

export const lookupSymbol = (symbol: string) =>
  api
    .get<{
      symbol: string;
      name: string;
      price: number | null;
      currency: string;
    } | null>("/investments/lookup", { params: { symbol } })
    .then((r) => r.data);

export const fetchUsdRate = () =>
  lookupSymbol("USDARS=X").then((data) => {
    if (!data || !data.price) return null;
    return {
      rate: data.price,
      date: new Date().toISOString().split("T")[0],
      source: "Yahoo",
    };
  });

export const lookupSymbols = (symbols: string[]) =>
  api
    .get<Record<string, { symbol: string; name: string; price: number | null; currency: string }>>(
      "/investments/lookup-batch",
      { params: { symbols: symbols.join(",") } },
    )
    .then((r) => r.data);

export const deleteInvestment = (id: number) =>
  api.delete(`/investments/${id}`).then((r) => r.data);

export const getSettings = () =>
  api.get<Record<string, string | boolean>>("/settings").then((r) => r.data);

export const putSetting = (key: string, value: string) =>
  api.put(`/settings/${key}`, { value }).then((r) => r.data);

export const deleteSetting = (key: string) => api.delete(`/settings/${key}`).then((r) => r.data);

export const deleteBrokerSettings = (broker: string) =>
  api.delete(`/settings/broker/${broker}`).then((r) => r.data);

export const syncIOL = () =>
  api
    .post<{
      broker: string;
      created: number;
      updated: number;
      removed: number;
      total: number;
    }>("/investments/sync/iol")
    .then((r) => r.data);

export const syncPPI = () =>
  api
    .post<{
      broker: string;
      created: number;
      updated: number;
      removed: number;
    }>("/investments/sync/ppi")
    .then((r) => r.data);

export const getUsdRate = () =>
  api
    .get<{
      rate: number;
      date: string;
      source: string;
      warning?: string;
    }>("/fx/usd-rate", { params: { purpose: "display" } })
    .then((r) => r.data);

export const refreshManualPrices = () =>
  api.post<{ updated: number }>("/investments/refresh-manual-prices").then((r) => r.data);

export const getManualCashBalances = () =>
  api
    .get<Record<string, { ars: number | null; usd: number | null }>>(
      "/investments/manual-cash-balances",
    )
    .then((r) => r.data);

export const putManualCashBalance = (broker: string, ars: number | null, usd: number | null) =>
  api
    .put(`/investments/manual-cash-balances/${encodeURIComponent(broker)}`, {
      ars,
      usd,
    })
    .then((r) => r.data);

export const deleteManualCashBalance = (broker: string) =>
  api.delete(`/investments/manual-cash-balances/${encodeURIComponent(broker)}`).then((r) => r.data);

export const getCashBalances = () =>
  api
    .get<{
      iol: {
        ars: number | null;
        usd: number | null;
        configured: boolean;
        error?: string;
      };
      ppi: {
        ars: number | null;
        usd: number | null;
        configured: boolean;
        error?: string;
        _raw_keys?: string[];
      };
    }>("/investments/cash-balances")
    .then((r) => r.data);

export const getTopMerchants = (params?: {
  month?: string;
  person?: string;
  bank?: string;
  limit?: number;
}) => api.get<TopMerchant[]>("/dashboard/top-merchants", { params }).then((r) => r.data);

// Notifications
export const markNotificationRead = (id: number) =>
  api.put(`/notifications/${id}/read`).then((r) => r.data);
export const markAllNotificationsRead = () =>
  api.put("/notifications/read-all").then((r) => r.data);
export const acceptGroupInvitation = (id: number) =>
  api.post(`/notifications/${id}/accept`).then((r) => r.data);
export const rejectGroupInvitation = (id: number) =>
  api.post(`/notifications/${id}/reject`).then((r) => r.data);
export const deleteNotification = (id: number) =>
  api.delete(`/notifications/${id}`).then((r) => r.data);
export const deleteAllReadNotifications = () =>
  api.delete("/notifications/read-all").then((r) => r.data);
export const deleteAllNotifications = () => api.delete("/notifications/all").then((r) => r.data);

// Family Group
export const getMyGroup = () => api.get<FamilyGroup | null>("/groups/me").then((r) => r.data);
export const inviteToGroup = (inviteCode: string) =>
  api.post("/groups/invite", { invite_code: inviteCode }).then((r) => r.data);
export const getMyInviteCode = () =>
  api.get<{ invite_code: string }>("/groups/my-invite-code").then((r) => r.data);
export const generateInviteCode = () =>
  api.post<{ invite_code: string }>("/groups/generate-invite-code").then((r) => r.data);
export const leaveGroup = () => api.delete("/groups/leave").then((r) => r.data);

// Accounts
export const getAccounts = () => api.get<Account[]>("/accounts").then((r) => r.data);
export const createAccount = (data: { name: string; type: string }) =>
  api.post<Account>("/accounts", data).then((r) => r.data);
export const updateAccount = (id: number, data: { name?: string; type?: string }) =>
  api.put<Account>(`/accounts/${id}`, data).then((r) => r.data);
export const deleteAccount = (id: number) => api.delete(`/accounts/${id}`).then((r) => r.data);

// Cards
export const getCards = () => api.get<Card[]>("/cards").then((r) => r.data);
export const createCard = (data: {
  card_name: string;
  bank?: string;
  holder?: string;
  card_type?: string;
  linked_account_id?: number | null;
}) => api.post<Card>("/cards", data).then((r) => r.data);
export const updateCard = (
  id: number,
  data: {
    card_name?: string;
    bank?: string;
    holder?: string;
    card_type?: string;
    linked_account_id?: number | null;
  },
) => api.put<Card>(`/cards/${id}`, data).then((r) => r.data);
export const deleteCard = (id: number) => api.delete(`/cards/${id}`).then((r) => r.data);

// Import Jobs
export async function createImportJob(
  file: File,
  signal?: AbortSignal,
  onUploadProgress?: (progress: number) => void,
): Promise<ImportJob> {
  const formData = new FormData();
  formData.append("file", file);
  const res = await api.post("/import-jobs", formData, {
    headers: { "Content-Type": "multipart/form-data" },
    signal, // Pass abort signal to axios
    onUploadProgress: (progressEvent) => {
      if (onUploadProgress && progressEvent.total) {
        const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
        onUploadProgress(progress);
      }
    },
  });
  return res.data;
}

export async function listImportJobs(status?: string): Promise<ImportJob[]> {
  const res = await api.get("/import-jobs", { params: { status } });
  return res.data;
}

export async function getImportJob(jobId: number): Promise<ImportJob> {
  const res = await api.get(`/import-jobs/${jobId}`);
  return res.data;
}

export async function confirmImportJob(
  jobId: number,
  rows: SmartImportRow[],
  cardsMapping?: CardsMapping,
): Promise<{ imported: number; skipped: number; scheduled: number }> {
  const res = await api.post(`/import-jobs/${jobId}/confirm`, {
    rows,
    cards_mapping: cardsMapping,
  });
  return res.data;
}

export async function deleteImportJob(jobId: number): Promise<void> {
  await api.delete(`/import-jobs/${jobId}`);
}

// ── Admin API ──────────────────────────────────────────────

export const getAdminSlug = () => api.get<{ slug: string }>("/admin/slug").then((r) => r.data);

export const setAdminStepUpToken = (token: string | null) => {
  adminStepUpToken = token;
};

export const adminStepUp = (password: string, mfaCode?: string) =>
  api
    .post<{ step_up_token: string; expires_in: number }>("/admin/step-up", {
      password,
      mfa_code: mfaCode,
    })
    .then((r) => {
      adminStepUpToken = r.data.step_up_token;
      return r.data;
    });

export const getAdminUsers = (params?: { search?: string; page?: number; per_page?: number }) =>
  api.get("/admin/users", { params }).then((r) => r.data);

export const getAdminUser = (id: number) => api.get(`/admin/users/${id}`).then((r) => r.data);

export const blockUser = (id: number, reason: string) =>
  api.put(`/admin/users/${id}/block`, { reason }).then((r) => r.data);

export const unblockUser = (id: number) =>
  api.put(`/admin/users/${id}/unblock`).then((r) => r.data);

export const toggleAdmin = (id: number) => api.put(`/admin/users/${id}/admin`).then((r) => r.data);

export const getAuditLogs = (params?: {
  user_id?: number;
  action?: string;
  page?: number;
  per_page?: number;
}) => api.get("/admin/audit-logs", { params }).then((r) => r.data);

export const getLoginErrors = (params?: { days?: number }) =>
  api.get("/admin/login-errors", { params }).then((r) => r.data);

export const getAdminReports = (params?: { user_id?: number; month?: string; status?: string }) =>
  api.get("/admin/reports", { params }).then((r) => r.data);

export const deleteAdminReport = (id: number) =>
  api.delete(`/admin/reports/${id}`).then((r) => r.data);

export const deleteAdminReportByMonth = (userId: number, month: string) =>
  api.delete(`/admin/reports/user/${userId}/month/${month}`).then((r) => r.data);

export const generateAdminReport = (userId: number, month: string) =>
  api.post("/admin/reports/generate", { user_id: userId, month }).then((r) => r.data);

export const generateAllReports = (month: string) =>
  api.post(`/admin/reports/generate-all?month=${month}`).then((r) => r.data);

export const getSystemHealth = () => api.get("/admin/system/health").then((r) => r.data);

export interface UvaRefreshResponse {
  date: string;
  value: number;
  source: string;
  fetched_at: string | null;
  refreshed: boolean;
}

/** Admin-only: force a fresh BCRA UVA value. */
export const refreshUvaRate = () =>
  api.post<UvaRefreshResponse>("/admin/system/uva/refresh").then((r) => r.data);

export const getMetricsUsage = () => api.get("/admin/metrics/usage").then((r) => r.data);

export const getMetricsSystem = () => api.get("/admin/metrics/system").then((r) => r.data);

export const getTaskStatus = () => api.get("/admin/system/tasks").then((r) => r.data);

// ── Admin: categorization reviews (issue #466) ─────────────────────
// Internal review of miscategorized expenses. Admin-only; nothing here is
// user-facing. Filters only select what is displayed: they never scan.

export const getCategorizationReviews = (params?: ReviewFilters) =>
  api
    .get<CategorizationReviewsResponse>("/admin/categorization-reviews", { params })
    .then((r) => r.data);

export const getCategorizationReview = (id: number) =>
  api.get<CategorizationReviewDetail>(`/admin/categorization-reviews/${id}`).then((r) => r.data);

export const acceptCategorizationReview = (id: number, categoryId?: number) =>
  api
    .post<CategorizationReviewDetail>(`/admin/categorization-reviews/${id}/accept`, {
      category_id: categoryId ?? null,
    })
    .then((r) => r.data);

export const rejectCategorizationReview = (id: number) =>
  api
    .post<CategorizationReviewDetail>(`/admin/categorization-reviews/${id}/reject`)
    .then((r) => r.data);

export const investigateCategorizationReview = (id: number) =>
  api
    .post<CategorizationReviewDetail>(`/admin/categorization-reviews/${id}/investigate`)
    .then((r) => r.data);

export const bulkAcceptCategorizationReviews = (body: {
  min_score: number;
  user_id?: number;
  max_items?: number;
  dry_run?: boolean;
}) =>
  api.post<BulkAcceptResult>("/admin/categorization-reviews/bulk-accept", body).then((r) => r.data);

export const scanCategorizationReviews = (body: {
  user_id?: number;
  use_llm?: boolean;
  persist?: boolean;
}) => api.post("/admin/categorization-reviews/scan", body).then((r) => r.data);

export const getAdminSettings = () => api.get("/admin/system/settings").then((r) => r.data);

export const updateAdminSetting = (key: string, value: string) =>
  api.put("/admin/system/settings", { key, value }).then((r) => r.data);

export const requestImpersonation = (userId: number) =>
  api.post(`/admin/impersonate/request/${userId}`).then((r) => r.data);

export const getImpersonationMessages = (sessionId: number) =>
  api.get(`/admin/impersonate/${sessionId}/messages`).then((r) => r.data);

export const sendImpersonationMessage = (sessionId: number, message: string) =>
  api.post(`/admin/impersonate/${sessionId}/messages`, { message }).then((r) => r.data);

export const endImpersonation = (sessionId: number) =>
  api.post(`/admin/impersonate/end/${sessionId}`).then((r) => r.data);

export const bulkNotify = (userIds: number[], title: string, body: string) =>
  api.post("/admin/bulk/notify", { user_ids: userIds, title, body }).then((r) => r.data);

export const cleanupAuditLogs = () => api.post("/admin/cleanup/audit-logs").then((r) => r.data);

export const sendNotificationToUser = (userId: number, title: string, body: string) =>
  api.post(`/admin/users/${userId}/send-notification`, { title, body }).then((r) => r.data);

export const getPlatformLogs = (params?: {
  level?: string;
  module?: string;
  search?: string;
  page?: number;
  per_page?: number;
}) => api.get("/admin/platform-logs", { params }).then((r) => r.data);

export const runTask = (taskName: string) =>
  api.post(`/admin/system/tasks/${taskName}/run`).then((r) => r.data);

export const unlockUser = (id: number) => api.post(`/admin/users/${id}/unlock`).then((r) => r.data);

export const getFeatureFlags = () => api.get("/admin/feature-flags").then((r) => r.data);

export const setFeatureFlag = (key: string, value: string) =>
  api.put(`/admin/feature-flags/${key}`, { value }).then((r) => r.data);
