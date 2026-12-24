import { api } from "./http";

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
