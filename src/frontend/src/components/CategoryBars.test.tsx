import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import CategoryBars from "./CategoryBars";

describe("CategoryBars", () => {
  it("renders the name, amount, share and selected state", () => {
    const onSelect = vi.fn();
    render(
      <CategoryBars
        ariaLabel="Categorías"
        items={[
          {
            key: "cat:1",
            name: "Comida",
            color: "#ff0000",
            total: 1500,
            share: 0.75,
            selected: true,
            onSelect,
          },
          {
            key: "cat:2",
            name: "Transporte",
            color: "#00ff00",
            total: 500,
            share: 0.25,
            selected: false,
            onSelect,
          },
        ]}
      />,
    );

    const selected = screen.getByRole("button", { name: /Comida/ });
    const other = screen.getByRole("button", { name: /Transporte/ });

    expect(selected).toHaveAttribute("aria-pressed", "true");
    expect(other).toHaveAttribute("aria-pressed", "false");
    expect(selected).toHaveTextContent("$ 1.500,00");
    expect(selected).toHaveTextContent("75,0%");
    expect(other).toHaveTextContent("$ 500,00");
    expect(other).toHaveTextContent("25,0%");

    fireEvent.click(other);
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("keeps child rows selectable", () => {
    render(
      <CategoryBars
        ariaLabel="Categorías"
        items={[
          {
            key: "group:Alimentación",
            name: "Alimentación",
            color: "#ef4444",
            total: 900,
            share: 0.9,
            depth: 0,
            selected: true,
            onSelect: vi.fn(),
          },
          {
            key: "cat:1",
            name: "Supermercado",
            color: "#f87171",
            total: 600,
            share: 0.6,
            depth: 1,
            selected: false,
            onSelect: vi.fn(),
          },
        ]}
      />,
    );

    expect(screen.getByRole("button", { name: /Alimentación/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("button", { name: /Supermercado/ })).toBeInTheDocument();
  });
});
