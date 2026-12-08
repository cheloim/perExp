import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MobileHeader from "./MobileHeader";
import { APP_NAME } from "../config";

describe("MobileHeader", () => {
  it("usa la inicial de la app y abre las notificaciones", () => {
    const onOpenNotifications = vi.fn();
    render(
      <MemoryRouter>
        <MobileHeader
          unreadCount={3}
          onOpenUserPanel={vi.fn()}
          onOpenNotifications={onOpenNotifications}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText(APP_NAME.trim().charAt(0).toUpperCase())).toBeInTheDocument();

    fireEvent.click(screen.getByRole("link", { name: "3 notificaciones sin leer" }));
    expect(onOpenNotifications).toHaveBeenCalledTimes(1);
  });
});
