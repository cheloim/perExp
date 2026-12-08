import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import AdminPage from "./AdminPage";
import { getAdminUsers, refreshUvaRate } from "../api/client";

vi.mock("./admin/CategorizationReviewTab", () => ({
  default: () => <div>CATEGORIZATION_TAB</div>,
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getAdminUsers: vi.fn(async () => ({ users: [], total: 0 })),
    getSystemHealth: vi.fn(async () => ({
      redis: { connected: true, latency_ms: 1 },
      database: { connected: true, users_count: 1 },
      celery: { worker_count: 1 },
    })),
    getTaskStatus: vi.fn(async () => ({ tasks: [] })),
    getAdminSettings: vi.fn(async () => ({ settings: [] })),
    refreshUvaRate: vi.fn(async () => ({
      date: "2026-12-15",
      value: 2245.53,
      source: "BCRA",
      fetched_at: "2026-12-15T12:00:00",
      refreshed: true,
    })),
    getMe: vi.fn(async () => ({
      id: 1,
      email: "admin@example.com",
      full_name: "Admin",
      is_active: true,
      created_at: "",
      is_admin: true,
      mfa_enabled: false,
    })),
  };
});

vi.mock("../api/loans", () => ({
  getUvaRate: vi.fn(async () => ({
    date: "2026-12-15",
    value: 2245.53,
    source: "BCRA",
    fetched_at: "2026-12-15T12:00:00",
  })),
}));

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <AdminPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.defineProperty(window, "innerWidth", {
    value: 1440,
    writable: true,
    configurable: true,
  });
});

describe("AdminPage", () => {
  it("muestra el tab de Categorización junto a los existentes", () => {
    renderPage();

    for (const label of [
      "Usuarios",
      "Logs & Seguridad",
      "Reportes",
      "Sistema",
      "Métricas",
      "Categorización",
    ]) {
      expect(screen.getByRole("button", { name: label })).toBeInTheDocument();
    }
  });

  it("distingue un error de una lista vacía y ofrece reintentar", async () => {
    vi.mocked(getAdminUsers).mockRejectedValueOnce(new Error("500"));

    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los usuarios");
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });

  it("al hacer click en Categorización renderiza la revisión interna", () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Categorización" }));

    expect(screen.getByText("CATEGORIZATION_TAB")).toBeInTheDocument();
  });

  it("permite actualizar la UVA manualmente desde Sistema", async () => {
    renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Sistema" }));
    expect(await screen.findByText("Valor UVA BCRA")).toBeInTheDocument();
    expect(await screen.findByText("$ 2.245,53")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Actualizar UVA" }));

    expect(await screen.findByText(/UVA actualizada/)).toBeInTheDocument();
    expect(refreshUvaRate).toHaveBeenCalledTimes(1);
  });
});
