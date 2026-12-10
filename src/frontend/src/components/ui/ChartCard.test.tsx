import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import ChartCard from "./ChartCard";

describe("ChartCard", () => {
  it("renders the title once and keeps actions, legend and footer in their slots", () => {
    render(
      <ChartCard
        title="Gastos por categoría"
        subtitle="Noviembre 2026"
        actions={<button type="button">Ver tabla</button>}
        legend={<span>Leyenda</span>}
        footer={<span>Actualizado hoy</span>}
      >
        <div>Plot</div>
      </ChartCard>,
    );

    expect(screen.getAllByText("Gastos por categoría")).toHaveLength(1);
    expect(screen.getByRole("heading", { name: "Gastos por categoría" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver tabla" })).toBeInTheDocument();
    expect(screen.getByText("Leyenda")).toBeInTheDocument();
    expect(screen.getByText("Actualizado hoy")).toBeInTheDocument();
    expect(screen.getByText("Plot")).toBeInTheDocument();
  });
});
