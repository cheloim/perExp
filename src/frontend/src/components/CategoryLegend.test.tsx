import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import CategoryLegend from "./CategoryLegend";
import type { CategorySummary } from "../types";

function category(name: string, total: number): CategorySummary {
  return {
    category_id: null,
    category_name: name,
    category_color: "#3584e4",
    total,
    count: 1,
  };
}

const CATEGORIES = [
  category("Transporte", 200),
  category("Supermercado", 400),
  category("Ocio", 100),
];

const MANY_CATEGORIES = [
  category("Supermercado", 700),
  category("Transporte", 600),
  category("Vivienda", 500),
  category("Salud", 400),
  category("Ocio", 300),
  category("Educación", 200),
  category("Mascotas", 100),
];

describe("CategoryLegend", () => {
  it("sorts the categories by total in descending order", () => {
    render(
      <CategoryLegend
        categories={CATEGORIES}
        grandTotal={700}
        selectedCategoryName={null}
        onSelect={() => {}}
      />,
    );

    const items = screen.getAllByRole("button");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Supermercado");
    expect(items[1]).toHaveTextContent("Transporte");
    expect(items[2]).toHaveTextContent("Ocio");
  });

  it("calls onSelect with the clicked category name", () => {
    const onSelect = vi.fn();

    render(
      <CategoryLegend
        categories={CATEGORIES}
        grandTotal={700}
        selectedCategoryName={null}
        onSelect={onSelect}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: /Supermercado/ }));

    expect(onSelect).toHaveBeenCalledWith("Supermercado");
  });

  it("keeps the selected category visible when it is outside the top six", () => {
    render(
      <CategoryLegend
        categories={MANY_CATEGORIES}
        grandTotal={2800}
        selectedCategoryName="Mascotas"
        onSelect={() => {}}
      />,
    );

    const items = screen.getAllByRole("button");
    expect(items).toHaveLength(7);
    expect(items[6]).toHaveTextContent("Mascotas");
    expect(items[6]).toHaveAttribute("aria-pressed", "true");
  });

  it("exposes aria-pressed only for the selected category", () => {
    render(
      <CategoryLegend
        categories={CATEGORIES}
        grandTotal={700}
        selectedCategoryName="Transporte"
        onSelect={() => {}}
      />,
    );

    expect(screen.getByRole("button", { name: /Transporte/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Supermercado/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("shows an empty state without dividing by zero", () => {
    const { rerender } = render(
      <CategoryLegend
        categories={[]}
        grandTotal={0}
        selectedCategoryName={null}
        onSelect={() => {}}
      />,
    );

    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();

    rerender(
      <CategoryLegend
        categories={CATEGORIES}
        grandTotal={0}
        selectedCategoryName={null}
        onSelect={() => {}}
      />,
    );

    expect(screen.getByText("Sin datos")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("NaN%")).toBeNull();
  });
});
