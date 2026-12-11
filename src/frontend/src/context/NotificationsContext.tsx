import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import { useNavigate } from "react-router-dom";
import type { Notification } from "../types";
import { APP_NAME } from "../config";
import {
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification as apiDeleteNotification,
  deleteAllReadNotifications,
  deleteAllNotifications,
  downloadMonthlyReportHtml,
  AUTH_TOKEN_REFRESHED_EVENT,
  getStoredToken,
  isAccessTokenExpiring,
  refreshAccessToken,
} from "../api/client";
import { getNotifActionLabel, resolveNotificationTarget } from "../utils/notifications";
import { showToast } from "../utils/toast";

interface NotificationsState {
  notifications: Notification[];
  unreadCount: number;
  pendingCount: number;
  connected: boolean;
}

interface NotificationsContextValue extends NotificationsState {
  markRead: (id: number) => Promise<void>;
  markAllRead: () => Promise<void>;
  deleteNotification: (id: number) => Promise<void>;
  deleteAllRead: () => Promise<void>;
  deleteAll: () => Promise<void>;
  refresh: () => void;
  /** Notification whose detail is open over the current page, if any. */
  detailNotification: Notification | null;
  openDetail: (notification: Notification) => void;
  closeDetail: () => void;
  /** Navigate or download for a notification the user explicitly acted on. */
  activateNotification: (notification: Notification) => void;
}

const NotificationsContext = createContext<NotificationsContextValue | undefined>(undefined);

const BROADCAST_CHANNEL_NAME = "notif-sync";
const WORKER_URL = import.meta.env.DEV
  ? "/src/workers/notifications.worker.ts"
  : "/assets/notifications.worker.js";

/** How hard a notification taps the user on the shoulder, and for how long. */
function toastSeverity(n: Notification): {
  type: "info" | "success" | "error";
  duration: number;
} {
  switch (n.type) {
    case "import_ready":
    case "monthly_report_ready":
      return { type: "success", duration: 9000 };
    case "import_failed":
    case "monthly_report_failed":
      return { type: "error", duration: 12000 };
    case "budget_warning":
      return {
        type: (n.data as { status?: string } | undefined)?.status === "exceeded" ? "error" : "info",
        duration: 9000,
      };
    default:
      return { type: "info", duration: 9000 };
  }
}

interface WorkerMessage {
  type: "initial" | "notification" | "counts_update" | "token_expired" | "error" | "connected";
  notifications?: Notification[];
  notification?: Notification;
  unread_count?: number;
  pending_count?: number;
  message?: string;
}

interface WorkerOutgoingMessage {
  type: "new_token" | "force_refresh" | "disconnect";
  token?: string;
}

export function NotificationsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();

  const [state, setState] = useState<NotificationsState>({
    notifications: [],
    unreadCount: 0,
    pendingCount: 0,
    connected: false,
  });

  const [port, setPort] = useState<MessagePort | null>(null);
  const [broadcastChannel] = useState(() => new BroadcastChannel(BROADCAST_CHANNEL_NAME));
  const [detailNotification, setDetailNotification] = useState<Notification | null>(null);

  const stateRef = useRef(state);
  stateRef.current = state;

  // Update page title with unread count
  useEffect(() => {
    if (state.unreadCount > 0) {
      document.title = `(${state.unreadCount > 9 ? "9+" : state.unreadCount}) ${APP_NAME}`;
    } else {
      document.title = APP_NAME;
    }
  }, [state.unreadCount]);

  const markRead = useCallback(async (id: number) => {
    try {
      const n = stateRef.current.notifications.find((n) => n.id === id);
      if (n?.read) return;

      await markNotificationRead(id);
      setState((s) => ({
        ...s,
        notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)),
        unreadCount: Math.max(0, s.unreadCount - 1),
      }));
    } catch (err) {
      console.error("[NotificationsContext] markRead failed", err);
    }
  }, []);

  const activateNotification = useCallback(
    (notification: Notification) => {
      const target = resolveNotificationTarget(notification);
      if (!target) return;

      if (target.kind === "download") {
        void downloadMonthlyReportHtml(target.month);
      } else {
        navigate(target.path);
      }
    },
    [navigate],
  );

  const openDetail = useCallback(
    (notification: Notification) => {
      // Opening the detail is an explicit read: the user is looking at it.
      void markRead(notification.id);
      setDetailNotification(notification);
    },
    [markRead],
  );

  const closeDetail = useCallback(() => setDetailNotification(null), []);

  const markAllRead = useCallback(async () => {
    try {
      await markAllNotificationsRead();
      setState((s) => ({
        ...s,
        notifications: s.notifications.map((n) => ({ ...n, read: true })),
        unreadCount: 0,
      }));
    } catch (err) {
      console.error("[NotificationsContext] markAllRead failed", err);
    }
  }, []);

  /**
   * Delete a notification.
   *
   * #455: this used to await the response before touching state and the panel
   * then called `refresh()`, which reconnects the SSE stream and re-reads the
   * whole list from the server. When that read landed before the DELETE
   * committed, the deleted notification came back. The row now goes away
   * immediately and comes back only if the delete really failed.
   */
  const deleteNotification = useCallback(async (id: number) => {
    const snapshot = stateRef.current.notifications;
    const target = snapshot.find((n) => n.id === id);
    if (!target) return;

    setState((s) => ({
      ...s,
      notifications: s.notifications.filter((n) => n.id !== id),
      unreadCount: target.read ? s.unreadCount : Math.max(0, s.unreadCount - 1),
    }));

    try {
      await apiDeleteNotification(id);
    } catch (err) {
      console.error("[NotificationsContext] deleteNotification failed", err);
      setState((s) => ({
        ...s,
        notifications: snapshot,
        unreadCount: target.read ? s.unreadCount : s.unreadCount + 1,
      }));
      showToast("No se pudo eliminar la notificación", "error", 6000, "bottom-center");
    }
  }, []);

  /** Ask the stream for the current server-side state. */
  const refresh = useCallback(() => {
    if (port) {
      port.postMessage({ type: "force_refresh" } as WorkerOutgoingMessage);
    }
  }, [port]);

  const deleteAllRead = useCallback(async () => {
    const readIds = new Set(stateRef.current.notifications.filter((n) => n.read).map((n) => n.id));
    if (readIds.size === 0) return;

    setState((s) => ({ ...s, notifications: s.notifications.filter((n) => !n.read) }));

    try {
      await deleteAllReadNotifications();
      // Only now: the stream re-reads the list, and the DELETE has committed, so
      // what comes back is already without the cleared ones.
      refresh();
    } catch (err) {
      console.error("[NotificationsContext] deleteAllRead failed", err);
      showToast(
        "No se pudieron eliminar las notificaciones leídas",
        "error",
        6000,
        "bottom-center",
      );
      refresh();
    }
  }, [refresh]);

  const deleteAll = useCallback(async () => {
    const {
      notifications: snapshot,
      unreadCount: previousUnread,
      pendingCount: previousPending,
    } = stateRef.current;
    if (snapshot.length === 0) return;

    setState((s) => ({ ...s, notifications: [], unreadCount: 0, pendingCount: 0 }));
    setDetailNotification(null);

    try {
      await deleteAllNotifications();
      // The stream re-reads after the DELETE commits, so it cannot resurrect
      // rows the user just cleared.
      refresh();
    } catch (err) {
      console.error("[NotificationsContext] deleteAll failed", err);
      setState((s) => ({
        ...s,
        notifications: snapshot,
        unreadCount: previousUnread,
        pendingCount: previousPending,
      }));
      showToast("No se pudieron eliminar las notificaciones", "error", 6000, "bottom-center");
    }
  }, [refresh]);

  const handleNewNotification = useCallback(
    (notification: Notification) => {
      const target = resolveNotificationTarget(notification);
      const actionLabel = getNotifActionLabel(notification);
      const { type, duration } = toastSeverity(notification);

      showToast(notification.title, type, duration, "bottom-center", {
        body: notification.body,
        // The action is the whole point of the toast: it takes the user to the
        // thing the notification is about, instead of just telling them.
        action:
          target && actionLabel
            ? {
                label: actionLabel,
                // Open the detail over the current page; navigating is the
                // user's next choice, not a side effect of reading the toast.
                onClick: () => openDetail(notification),
              }
            : undefined,
      });

      setState((s) => {
        const exists = s.notifications.some((n) => n.id === notification.id);
        if (exists) {
          return {
            ...s,
            notifications: s.notifications.map((n) =>
              n.id === notification.id ? notification : n,
            ),
          };
        }
        return {
          ...s,
          notifications: [notification, ...s.notifications],
        };
      });
    },
    [openDetail],
  );

  const handleCountsUpdate = useCallback((unread_count: number, pending_count: number) => {
    setState((s) => ({
      ...s,
      unreadCount: unread_count,
      pendingCount: pending_count,
    }));
  }, []);

  useEffect(() => {
    const token = localStorage.getItem("auth_token");
    if (!token) return;

    let workerPort: MessagePort | null = null;

    try {
      const worker = new SharedWorker(new URL(WORKER_URL, import.meta.url), {
        name: "notifications-worker",
      });
      workerPort = worker.port;
      workerPort.start();
      workerPort.postMessage({
        type: "new_token",
        token,
      } as WorkerOutgoingMessage);
    } catch {
      setState((s) => ({ ...s, connected: false }));
      return;
    }

    setPort(workerPort);

    const handleMessage = (e: MessageEvent) => {
      const msg = e.data as WorkerMessage;

      if (msg.type === "connected") {
        setState((s) => ({ ...s, connected: true }));
      } else if (msg.type === "initial") {
        setState((s) => ({
          ...s,
          notifications: msg.notifications ?? [],
          unreadCount: msg.unread_count ?? 0,
          pendingCount: msg.pending_count ?? 0,
          connected: true,
        }));
      } else if (msg.type === "notification" && msg.notification) {
        handleNewNotification(msg.notification);
        broadcastChannel.postMessage({
          type: "notification_update",
          notification: msg.notification,
        });
      } else if (msg.type === "counts_update") {
        handleCountsUpdate(
          msg.unread_count ?? stateRef.current.unreadCount,
          msg.pending_count ?? stateRef.current.pendingCount,
        );
        broadcastChannel.postMessage({
          type: "counts_update",
          unread_count: msg.unread_count,
          pending_count: msg.pending_count,
        });
      } else if (msg.type === "token_expired") {
        setState((s) => ({ ...s, connected: false }));
        // The worker reconnects with the same token; when that token is the
        // one that expired, refresh it and let the event below restart SSE.
        if (isAccessTokenExpiring(5 * 60)) void refreshAccessToken();
      }
    };

    workerPort.addEventListener("message", handleMessage);

    return () => {
      workerPort!.removeEventListener("message", handleMessage);
      workerPort!.postMessage({ type: "disconnect" } as WorkerOutgoingMessage);
      workerPort!.close();
      setPort(null);
    };
  }, [broadcastChannel, handleNewNotification, handleCountsUpdate]);

  // A silent refresh rotates the access token; hand it to the worker so the
  // SSE stream reconnects with credentials that still work.
  useEffect(() => {
    if (!port) return;
    const onRefreshed = () => {
      const token = getStoredToken();
      if (!token) return;
      port.postMessage({ type: "new_token", token } as WorkerOutgoingMessage);
      port.postMessage({ type: "force_refresh" } as WorkerOutgoingMessage);
    };
    window.addEventListener(AUTH_TOKEN_REFRESHED_EVENT, onRefreshed);
    return () => window.removeEventListener(AUTH_TOKEN_REFRESHED_EVENT, onRefreshed);
  }, [port]);

  useEffect(() => {
    const handleBroadcast = (e: MessageEvent) => {
      const msg = e.data;

      if (msg.type === "notification_update" && msg.notification) {
        handleNewNotification(msg.notification);
      } else if (msg.type === "counts_update") {
        handleCountsUpdate(
          msg.unread_count ?? stateRef.current.unreadCount,
          msg.pending_count ?? stateRef.current.pendingCount,
        );
      }
    };

    broadcastChannel.addEventListener("message", handleBroadcast);
    return () => broadcastChannel.removeEventListener("message", handleBroadcast);
  }, [broadcastChannel, handleNewNotification, handleCountsUpdate]);

  return (
    <NotificationsContext.Provider
      value={{
        ...state,
        markRead,
        markAllRead,
        deleteNotification,
        deleteAllRead,
        deleteAll,
        refresh,
        detailNotification,
        openDetail,
        closeDetail,
        activateNotification,
      }}
    >
      {children}
    </NotificationsContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationsContext);
  if (!context) {
    throw new Error("useNotifications must be used within NotificationsProvider");
  }
  return context;
}
