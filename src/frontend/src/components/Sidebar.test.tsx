import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Sidebar, { type SidebarTab } from "./Sidebar";
import { ThemeProvider } from "../context/ThemeContext";

vi.mock("./ImportUploadButton", () => ({
  default: () => (
    <button type="button" data-tour="sidebar-import">
      Importar
    </button>
  ),
}));

const TABS: SidebarTab[] = [
  { path: "/", label: "Dashboard", icon: "home", exact: true },
  { path: "/expenses", label: "Gastos", icon: "expenses", exact: false },
  { path: "/reports", label: "Reportes", icon: "report", exact: true, group: "tools" },
];

type SidebarOverrides = Partial<React.ComponentProps<typeof Sidebar>>;

function sidebarUi(overrides: SidebarOverrides = {}) {
  return (
    <MemoryRouter>
      <ThemeProvider>
        <Sidebar
          tabs={TABS}
          unreadCount={0}
          pinned
          onTogglePinned={vi.fn()}
          onOpenUserPanel={vi.fn()}
          onOpenNotifications={vi.fn()}
          onOpenAssistant={vi.fn()}
          {...overrides}
        />
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe("Sidebar", () => {
  it("expone el estado del pin y dispara el toggle", () => {
    const onTogglePinned = vi.fn();
    const { rerender } = render(sidebarUi({ pinned: false, onTogglePinned }));

    const pin = screen.getByRole("button", { name: "Fijar menú" });
    expect(pin).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(pin);
    expect(onTogglePinned).toHaveBeenCalledTimes(1);

    rerender(sidebarUi({ pinned: true, onTogglePinned }));
    const unpin = screen.getByRole("button", { name: "Desfijar menú" });
    expect(unpin).toHaveAttribute("aria-pressed", "true");
  });

  it("agrupa la navegación en Principal, Avisos y Herramientas", () => {
    render(sidebarUi({ pinned: true }));

    expect(screen.getByText("Principal")).toBeInTheDocument();
    expect(screen.getByText("Avisos")).toBeInTheDocument();
    expect(screen.getByText("Herramientas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Reportes" })).toBeInTheDocument();
  });

  it("abre el asistente desde Herramientas", () => {
    const onOpenAssistant = vi.fn();
    render(sidebarUi({ onOpenAssistant }));

    fireEvent.click(screen.getByRole("button", { name: "Abrir asistente" }));

    expect(onOpenAssistant).toHaveBeenCalledTimes(1);
  });

  it("abre el centro de notificaciones desde la fila de Avisos", () => {
    const onOpenNotifications = vi.fn();
    render(sidebarUi({ unreadCount: 2, onOpenNotifications }));

    fireEvent.click(screen.getByRole("link", { name: "Notificaciones, 2 sin leer" }));

    expect(onOpenNotifications).toHaveBeenCalledTimes(1);
  });

  it("abre el panel de cuenta con el nombre del usuario", () => {
    const onOpenUserPanel = vi.fn();
    render(sidebarUi({ userName: "Ana Pérez", onOpenUserPanel }));

    expect(screen.getByText("Ana Pérez")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Mi cuenta/ }));

    expect(onOpenUserPanel).toHaveBeenCalledTimes(1);
  });

  it("cambia el tema desde el header", () => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    render(sidebarUi());

    const toggle = screen.getByRole("button", { name: "Cambiar tema" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
  });
});
