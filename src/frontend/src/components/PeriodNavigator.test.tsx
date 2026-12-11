import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PeriodNavigator from "./PeriodNavigator";

describe("PeriodNavigator", () => {
  it("moves to the previous and next month with the arrow buttons", () => {
    const onChange = vi.fn();
    render(<PeriodNavigator month="2026-12" onChange={onChange} />);

    fireEvent.click(screen.getByRole("button", { name: "Mes siguiente" }));
    expect(onChange).toHaveBeenLastCalledWith("2027-01");

    fireEvent.click(screen.getByRole("button", { name: "Mes anterior" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11");
  });

  it("uses a compact month select on mobile", () => {
    const onChange = vi.fn();
    render(<PeriodNavigator month="2026-12" onChange={onChange} compact />);

    fireEvent.change(screen.getByRole("combobox", { name: "Período" }), {
      target: { value: "2026-11" },
    });

    expect(onChange).toHaveBeenCalledWith("2026-11");
  });
});
