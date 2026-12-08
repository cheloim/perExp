import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SummaryBar from "./SummaryBar";

describe("SummaryBar", () => {
  it("renders four cells and links only the cells with href", () => {
    render(
      <MemoryRouter>
        <SummaryBar
          ariaLabel="Resumen"
          items={[
            { label: "Total", value: "$ 1.000" },
            { label: "Gastos", value: "$ 500", href: "/expenses" },
            { label: "Cuotas", value: "$ 200" },
            { label: "Variación", value: "↑ 8%", tone: "danger" },
          ]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByRole("region", { name: "Resumen" })).toBeInTheDocument();
    expect(screen.getByText("Total")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Gastos/ })).toHaveAttribute("href", "/expenses");
    expect(screen.queryByRole("link", { name: /Total/ })).not.toBeInTheDocument();
  });
});
