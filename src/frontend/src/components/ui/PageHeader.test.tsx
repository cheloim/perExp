import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import PageHeader from "./PageHeader";

describe("PageHeader", () => {
  it("renders title, subtitle, badge and actions", () => {
    render(
      <PageHeader
        title="Dashboard"
        subtitle="Noviembre 2026"
        badge={<span>3 sin categoría</span>}
        actions={<button type="button">Nuevo gasto</button>}
      />,
    );

    expect(screen.getByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByText("Noviembre 2026")).toBeInTheDocument();
    expect(screen.getByText("3 sin categoría")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo gasto" })).toBeInTheDocument();
  });
});
