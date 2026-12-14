import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MobileHeader from "./MobileHeader";
import { APP_NAME } from "../config";
import { ThemeProvider } from "../context/ThemeContext";

describe("MobileHeader", () => {
  it("usa la inicial de la app y abre las notificaciones", () => {
    const onOpenNotifications = vi.fn();
    render(
      <MemoryRouter>
        <ThemeProvider>
          <MobileHeader
            unreadCount={3}
            onOpenUserPanel={vi.fn()}
            onOpenNotifications={onOpenNotifications}
          />
        </ThemeProvider>
      </MemoryRouter>,
    );

    expect(screen.getByText(APP_NAME.trim().charAt(0).toUpperCase())).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "3 notificaciones sin leer" }));
    expect(onOpenNotifications).toHaveBeenCalledTimes(1);
  });

  it("vuelve a vista rápida desde el header de la Mini App", () => {
    const onBackToQuickView = vi.fn();
    render(
      <MemoryRouter>
        <ThemeProvider>
          <MobileHeader
            unreadCount={0}
            onOpenUserPanel={vi.fn()}
            onOpenNotifications={vi.fn()}
            onBackToQuickView={onBackToQuickView}
          />
        </ThemeProvider>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole("button", { name: "Volver a vista rápida" }));
    expect(onBackToQuickView).toHaveBeenCalledTimes(1);
  });

  it("cambia el tema desde el header mobile", () => {
    localStorage.clear();
    document.documentElement.classList.remove("dark");
    render(
      <MemoryRouter>
        <ThemeProvider>
          <MobileHeader unreadCount={0} onOpenUserPanel={vi.fn()} onOpenNotifications={vi.fn()} />
        </ThemeProvider>
      </MemoryRouter>,
    );

    const toggle = screen.getByRole("button", { name: "Cambiar tema" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(toggle);

    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(document.documentElement).toHaveClass("dark");
  });
});
