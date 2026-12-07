import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ClasificacionPage from "./ClasificacionPage";

const h = vi.hoisted(() => ({
  getCategories: vi.fn(),
  getTags: vi.fn(),
}));

vi.mock("../api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/client")>();
  return {
    ...actual,
    getCategories: h.getCategories,
    getTags: h.getTags,
  };
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <ClasificacionPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("ClasificacionPage query states", () => {
  it("keeps categories visible when the tags query fails and retries it", async () => {
    h.getCategories.mockResolvedValue([
      { id: 1, name: "Comida", color: "#ff0000", keywords: "", parent_id: null },
    ]);
    h.getTags.mockRejectedValue(new Error("network"));

    renderPage();

    expect(await screen.findByText("Comida")).toBeInTheDocument();

    const alerts = await screen.findAllByRole("alert");
    expect(alerts).toHaveLength(2);
    for (const alert of alerts) {
      expect(alert).toHaveTextContent("No pudimos cargar las cuentas y etiquetas.");
    }

    fireEvent.click(screen.getAllByRole("button", { name: "Reintentar" })[0]);

    await waitFor(() => expect(h.getTags).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Comida")).toBeInTheDocument();
  });
});
