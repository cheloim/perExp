import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import FilterChip from "./FilterChip";

describe("FilterChip", () => {
  it("exposes aria-pressed and calls onClick", () => {
    const onClick = vi.fn();

    render(
      <FilterChip selected onClick={onClick}>
        Cuotas
      </FilterChip>,
    );

    const chip = screen.getByRole("button", { name: "Cuotas" });
    expect(chip).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(chip);

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("renders the unselected state and its missing extras", () => {
    render(
      <FilterChip selected={false} onClick={() => {}}>
        Cuotas
      </FilterChip>,
    );

    const chip = screen.getByRole("button", { name: "Cuotas" });
    expect(chip).toHaveAttribute("aria-pressed", "false");
    expect(chip.querySelector("[aria-hidden='true']")).toBeNull();
    expect(chip).toHaveTextContent(/^Cuotas$/);
  });

  it("does not call onClick when disabled", () => {
    const onClick = vi.fn();

    render(
      <FilterChip selected={false} onClick={onClick} disabled>
        Cuotas
      </FilterChip>,
    );

    const chip = screen.getByRole("button", { name: "Cuotas" });
    expect(chip).toBeDisabled();

    fireEvent.click(chip);

    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders the count and the decorative dot", () => {
    render(
      <FilterChip selected={false} onClick={() => {}} count={3} dotColor="#3584e4">
        Cuotas
      </FilterChip>,
    );

    expect(screen.getByText("(3)")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Cuotas/ }).querySelector("[aria-hidden='true']"),
    ).not.toBeNull();
  });
});
