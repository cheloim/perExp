import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import ActionMenu from "./ActionMenu";

describe("ActionMenu", () => {
  it("opens the menu and selects an item", () => {
    const onEdit = vi.fn();
    const onDelete = vi.fn();

    render(
      <ActionMenu
        label="Acciones para Supermercado Coto"
        items={[
          { label: "Editar gasto", onSelect: onEdit },
          { label: "Eliminar gasto", onSelect: onDelete, danger: true },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Acciones para Supermercado Coto" }));
    expect(
      screen.getByRole("menu", { name: "Acciones para Supermercado Coto" }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("menuitem", { name: "Editar gasto" }));

    expect(onEdit).toHaveBeenCalledTimes(1);
    expect(onDelete).not.toHaveBeenCalled();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Acciones para Supermercado Coto" })).toHaveFocus();
  });

  it("closes with Escape and restores focus to the trigger", async () => {
    render(<ActionMenu label="Acciones" items={[{ label: "Editar", onSelect: vi.fn() }]} />);

    const trigger = screen.getByRole("button", { name: "Acciones" });
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole("menuitem", { name: "Editar" })).toHaveFocus());

    fireEvent.keyDown(screen.getByRole("menu", { name: "Acciones" }), { key: "Escape" });

    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it("moves focus with the arrow keys", async () => {
    render(
      <ActionMenu
        label="Acciones"
        items={[
          { label: "Ver detalle", onSelect: vi.fn() },
          { label: "Editar", onSelect: vi.fn() },
          { label: "Eliminar", onSelect: vi.fn() },
        ]}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Acciones" }));
    await waitFor(() =>
      expect(screen.getByRole("menuitem", { name: "Ver detalle" })).toHaveFocus(),
    );

    fireEvent.keyDown(screen.getByRole("menu", { name: "Acciones" }), { key: "ArrowDown" });
    expect(screen.getByRole("menuitem", { name: "Editar" })).toHaveFocus();

    fireEvent.keyDown(screen.getByRole("menu", { name: "Acciones" }), { key: "End" });
    expect(screen.getByRole("menuitem", { name: "Eliminar" })).toHaveFocus();
  });
});
