import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import InstitutionalRoutes from "./InstitutionalRoutes";

class MockIntersectionObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <InstitutionalRoutes />
    </MemoryRouter>,
  );
}

describe("rutas públicas de guía", () => {
  it.each([
    ["/guide", "Manual de usuario"],
    ["/guide/budgeting", "Guía de Presupuestos"],
    ["/guide/smart-import", "Guía de Importación Inteligente"],
    ["/guide/telegram-bot", "Guía del Bot de Telegram"],
    ["/guide/ai-analysis", "Guía de Análisis con IA"],
    ["/guide/family-groups", "Grupos Familiares"],
    ["/guide/investments", "Guía de Inversiones"],
    ["/guide/categories", "Guía de Categorías"],
    ["/guide/recurring", "Guía de Gastos Recurrentes"],
  ])("renderiza la página específica en %s", async (path, heading) => {
    renderAt(path);

    expect(await screen.findByRole("heading", { level: 1, name: heading })).toBeInTheDocument();
  });
});
