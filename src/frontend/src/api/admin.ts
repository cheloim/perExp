import { api, setAdminStepUpToken } from "./http";
import type {
  BulkAcceptResult,
  CategorizationReviewDetail,
  CategorizationReviewsResponse,
  ReviewFilters,
} from "../types";

// ── Admin API ──────────────────────────────────────────────

export const getAdminSlug = () => api.get<{ slug: string }>("/admin/slug").then((r) => r.data);

export const adminStepUp = (password: string, mfaCode?: string) =>
  api
    .post<{ step_up_token: string; expires_in: number }>("/admin/step-up", {
      password,
      mfa_code: mfaCode,
    })
    .then((r) => {
      setAdminStepUpToken(r.data.step_up_token);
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
