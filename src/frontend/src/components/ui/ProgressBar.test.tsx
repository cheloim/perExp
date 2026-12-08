import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

import ProgressBar from "./ProgressBar";

describe("ProgressBar", () => {
  it("exposes the current value, max and accessible label", () => {
    render(
      <ProgressBar value={12} max={240} label="Cuotas pagadas de Hipotecario Banco Galicia" />,
    );

    const bar = screen.getByRole("progressbar", {
      name: "Cuotas pagadas de Hipotecario Banco Galicia",
    });

    expect(bar).toHaveAttribute("value", "12");
    expect(bar).toHaveAttribute("max", "240");
    expect(bar).toHaveClass("progress-bar");
  });

  it("accepts a custom class and defaults the max to 100", () => {
    render(<ProgressBar value={25} label="Avance del crédito" className="mt-2" />);

    const bar = screen.getByRole("progressbar", { name: "Avance del crédito" });

    expect(bar).toHaveClass("progress-bar", "mt-2");
    expect(bar).toHaveAttribute("max", "100");
  });
});
