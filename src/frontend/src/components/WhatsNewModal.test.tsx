import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import WhatsNewModal from "./WhatsNewModal";

describe("WhatsNewModal", () => {
  it("renders as a dialog and persists the dont-remind choice", () => {
    const onClose = vi.fn();
    render(<WhatsNewModal onClose={onClose} />);

    expect(screen.getByRole("dialog", { name: "Novedades" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /No recordarme esta versión/i }));
    fireEvent.click(screen.getByRole("button", { name: "Entendido" }));

    expect(onClose).toHaveBeenCalledWith(true);
  });
});
