import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import UserPanel from "./UserPanel";
import { ThemeProvider } from "../context/ThemeContext";
import {
  deleteMyAccount,
  getMe,
  getMfaStatus,
  getMonthlyReports,
  getMyGroup,
  getMyInviteCode,
  getSettings,
  getTelegramKey,
  getTelegramStatus,
  inviteToGroup,
  putSetting,
} from "../api/client";
import type { User } from "../types";

vi.mock("../api/client", () => ({
  getMe: vi.fn(),
  changePassword: vi.fn(),
  deleteMyAccount: vi.fn(),
  clearToken: vi.fn(),
  logoutSession: vi.fn(),
  logoutAllDevices: vi.fn(),
  getMyGroup: vi.fn(),
  inviteToGroup: vi.fn(),
  leaveGroup: vi.fn(),
  getTelegramKey: vi.fn(),
  getTelegramStatus: vi.fn(),
  getTelegramDeepLink: vi.fn(),
  regenerateTelegramKey: vi.fn(),
  getMyInviteCode: vi.fn(),
  generateInviteCode: vi.fn(),
  getSettings: vi.fn(),
  putSetting: vi.fn(),
  getMonthlyReports: vi.fn(),
  generateMonthlyReport: vi.fn(),
  downloadMonthlyReportHtml: vi.fn(),
  getMfaStatus: vi.fn(),
  setupMfa: vi.fn(),
  verifyMfa: vi.fn(),
  disableMfa: vi.fn(),
  storeToken: vi.fn(),
  telegramWebAppLogin: vi.fn(),
}));

const user: User = {
  id: 1,
  full_name: "Pérez, Ana",
  email: "ana@example.com",
  is_active: true,
  created_at: "2026-01-01T00:00:00Z",
  is_admin: false,
};

function renderPanel() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter>
      <ThemeProvider>
        <QueryClientProvider client={client}>
          <UserPanel open onClose={() => {}} />
        </QueryClientProvider>
      </ThemeProvider>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  vi.mocked(getMe).mockResolvedValue(user);
  vi.mocked(getMyGroup).mockResolvedValue(null);
  vi.mocked(getMyInviteCode).mockResolvedValue({ invite_code: "INV123" });
  vi.mocked(getTelegramKey).mockResolvedValue({ telegram_key: "TG123" });
  vi.mocked(getTelegramStatus).mockResolvedValue({ connected: false });
  vi.mocked(getSettings).mockResolvedValue({
    weekly_summary_enabled: "true",
    ai_suggestions_enabled: "true",
    budget_alerts_enabled: "true",
    notify_channel: "both",
  });
  vi.mocked(getMfaStatus).mockResolvedValue({ enabled: false });
  vi.mocked(getMonthlyReports).mockResolvedValue({ reports: [] });
});

describe("UserPanel", () => {
  it("asocia los labels de configuración con sus controles", async () => {
    renderPanel();

    expect(screen.getByLabelText(/Contraseña actual/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nueva contraseña/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Repetir nueva contraseña/)).toBeInTheDocument();
    expect(await screen.findByLabelText(/Código de invitación/)).toBeInTheDocument();
  });

  it("muestra el error de invitación asociado al campo", async () => {
    vi.mocked(inviteToGroup).mockRejectedValueOnce({
      response: { data: { detail: "Código inválido" } },
    });
    renderPanel();

    const input = await screen.findByLabelText(/Código de invitación/);
    fireEvent.change(input, { target: { value: "NOPE" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear grupo e invitar" }));

    expect(await screen.findByText("Código inválido")).toBeInTheDocument();
    const describedBy = input.getAttribute("aria-describedby");
    expect(describedBy).toBeTruthy();
    expect(document.getElementById(describedBy as string)).toHaveTextContent("Código inválido");
    expect(input).toHaveAttribute("aria-invalid", "true");
  });

  it("el toggle de tema expone su estado y cambia el tema", () => {
    renderPanel();

    const toggle = screen.getByRole("button", { name: /Cambiar tema/ });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveTextContent("Oscuro");
  });

  it("guarda el resumen semanal desde el switch", async () => {
    vi.mocked(getTelegramStatus).mockResolvedValue({ connected: true });
    renderPanel();

    const toggle = await screen.findByRole("switch", { name: "Enviar resumen semanal" });
    expect(toggle).toHaveAttribute("aria-checked", "true");

    fireEvent.click(toggle);

    await waitFor(() => expect(putSetting).toHaveBeenCalledWith("weekly_summary_enabled", "false"));
  });

  it("pide confirmación y credenciales antes de eliminar la cuenta", async () => {
    vi.mocked(deleteMyAccount).mockReturnValue(new Promise(() => {}) as never);
    renderPanel();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar cuenta" }));
    expect(screen.getByRole("dialog", { name: "Eliminar cuenta" })).toBeInTheDocument();
    expect(deleteMyAccount).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Entiendo, eliminar" }));
    const email = await screen.findByLabelText(/Confirmá tu email/);
    fireEvent.change(email, { target: { value: "ana@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Siguiente" }));

    const password = await screen.findByLabelText(/Ingresá tu contraseña/);
    expect(deleteMyAccount).not.toHaveBeenCalled();
    fireEvent.change(password, { target: { value: "secret" } });
    fireEvent.click(screen.getByRole("button", { name: "Eliminar cuenta" }));

    await waitFor(() => expect(deleteMyAccount).toHaveBeenCalledWith("secret"));
  });
});
