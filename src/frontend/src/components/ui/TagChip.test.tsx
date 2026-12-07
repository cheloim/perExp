import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

import TagChip from "./TagChip";

describe("TagChip", () => {
  it("calls the name, edit and delete actions independently", () => {
    const onActivate = vi.fn();
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <TagChip
        label="Supermercado"
        color="#26a269"
        onActivate={onActivate}
        onEdit={onEdit}
        onDelete={onDelete}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Supermercado" }));
    fireEvent.click(screen.getByRole("button", { name: "Editar Supermercado" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar Supermercado" }));

    expect(onActivate).toHaveBeenCalledTimes(1);
    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).toHaveBeenCalledTimes(1);
  });

  it("never nests buttons", () => {
    const { container } = render(
      <TagChip
        label="Supermercado"
        color="#26a269"
        onActivate={() => {}}
        onEdit={() => {}}
        onDelete={() => {}}
      />,
    );

    expect(container.querySelectorAll("button button")).toHaveLength(0);
  });

  it("renders the name as plain text when there is no activate action", () => {
    render(<TagChip label="Supermercado" color="#26a269" onEdit={() => {}} onDelete={() => {}} />);

    expect(screen.queryByRole("button", { name: "Supermercado" })).toBeNull();
    expect(screen.getByText("Supermercado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Editar Supermercado" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Eliminar Supermercado" })).toBeInTheDocument();
  });

  it("omits actions that have no handler", () => {
    render(<TagChip label="Supermercado" color="#26a269" />);

    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(screen.getByText("Supermercado")).toBeInTheDocument();
  });
});
