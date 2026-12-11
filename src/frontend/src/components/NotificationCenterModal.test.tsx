import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import NotificationCenterModal from "./NotificationCenterModal";
import type { Notification } from "../types";

const NOTIFICATION: Notification = {
  id: 7,
  type: "budget_warning",
  title: "Te pasaste del presupuesto",
  body: "Gastaste $55.479,67 este mes.\nRevisá el detalle antes de cerrar.",
  read: false,
  created_at: new Date().toISOString(),
  data: { status: "warning" },
};

const h = vi.hoisted(() => ({
  notifications: [] as Notification[],
  markRead: vi.fn(async () => {}),
  markAllRead: vi.fn(async () => {}),
  deleteNotification: vi.fn(async () => {}),
  deleteAllRead: vi.fn(async () => {}),
  deleteAll: vi.fn(async () => {}),
}));

vi.mock("../context/NotificationsContext", () => ({
  useNotifications: () => ({
    notifications: h.notifications,
    unreadCount: h.notifications.filter((n) => !n.read).length,
    pendingCount: 0,
    connected: true,
    markRead: h.markRead,
    markAllRead: h.markAllRead,
    deleteNotification: h.deleteNotification,
    deleteAllRead: h.deleteAllRead,
    deleteAll: h.deleteAll,
  }),
}));

vi.mock("../api/client", () => ({
  rejectGroupInvitation: vi.fn(),
  acceptGroupInvitation: vi.fn(),
  downloadMonthlyReportHtml: vi.fn(),
  deleteImportJob: vi.fn(async () => {}),
}));

vi.mock("../services/telegramWebApp", () => ({
  showBackButton: vi.fn(),
  hideBackButton: vi.fn(),
  hapticSuccess: vi.fn(),
  hapticLight: vi.fn(),
}));

function renderModal({
  isOpen = true,
  onClose = vi.fn(),
  onOpenDetail = vi.fn(),
}: {
  isOpen?: boolean;
  onClose?: () => void;
  onOpenDetail?: (notification: Notification) => void;
} = {}) {
  h.notifications = [NOTIFICATION];
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <NotificationCenterModal isOpen={isOpen} onClose={onClose} onOpenDetail={onOpenDetail} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("NotificationCenterModal", () => {
  beforeEach(() => {
    h.notifications = [];
    vi.clearAllMocks();
  });

  it("closes the panel after opening the detail", () => {
    const onClose = vi.fn();
    const onOpenDetail = vi.fn();

    renderModal({ onClose, onOpenDetail });

    expect(screen.getByRole("dialog", { name: "Notificaciones" })).toBeInTheDocument();

    fireEvent.click(screen.getByText(NOTIFICATION.title));

    expect(onOpenDetail).toHaveBeenCalledWith(NOTIFICATION);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders nothing when closed", () => {
    renderModal({ isOpen: false });

    expect(screen.queryByRole("dialog", { name: "Notificaciones" })).toBeNull();
  });
});
