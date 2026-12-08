import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import MobileNav from "./MobileNav";
import type { SidebarTab } from "./Sidebar";

const TABS: SidebarTab[] = [
  { path: "/", label: "Inicio", icon: "home", exact: true },
  { path: "/expenses", label: "Gastos", icon: "expenses", exact: false },
  { path: "/cat-dashboard", label: "Categorías", icon: "catDashboard", exact: false },
  { path: "/budget", label: "Presupuesto", icon: "chartBar", exact: false },
  { path: "/installments", label: "Programados", icon: "installments", exact: false },
  { path: "/loans", label: "Créditos", icon: "bank", exact: false },
];

function renderNav({
  showMore = false,
  onToggleMore = vi.fn(),
  initialPath = "/",
}: {
  showMore?: boolean;
  onToggleMore?: (show: boolean) => void;
  initialPath?: string;
} = {}) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <MobileNav tabs={TABS} showMore={showMore} onToggleMore={onToggleMore} />
    </MemoryRouter>,
  );
}

describe("MobileNav", () => {
  it("marca el destino actual con aria-current", () => {
    renderNav({ initialPath: "/expenses" });

    expect(screen.getByRole("link", { name: "Gastos" })).toHaveAttribute("aria-current", "page");
  });

  it("muestra los destinos restantes en Más y los cierra al elegir uno", () => {
    const onToggleMore = vi.fn();
    renderNav({ showMore: true, onToggleMore });

    const menu = screen.getByRole("menu", { name: "Menú de navegación adicional" });
    expect(menu).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Créditos" }));
    expect(onToggleMore).toHaveBeenCalledWith(false);
  });
});
