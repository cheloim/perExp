import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LoanFormModal from "./LoanFormModal";

function renderModal(onSubmit = vi.fn().mockResolvedValue(undefined)) {
  return {
    onSubmit,
    ...render(
      <LoanFormModal isOpen onClose={vi.fn()} onSubmit={onSubmit} isSaving={false} error={null} />,
    ),
  };
}

function fillRunningLoan() {
  fireEvent.change(screen.getByRole("combobox", { name: "Entidad" }), {
    target: { value: "Banco Galicia" },
  });
  fireEvent.change(screen.getByLabelText("Cuotas ya pagas"), { target: { value: "12" } });
  fireEvent.change(screen.getByLabelText(/Cuotas restantes/), { target: { value: "228" } });
  fireEvent.change(screen.getByLabelText(/Próximo vencimiento/), {
    target: { value: "10/12/2026" },
  });
  fireEvent.change(screen.getByLabelText(/TNA \(%\)/), { target: { value: "7.5" } });
  fireEvent.change(screen.getByLabelText(/TEA \(%\)/), { target: { value: "7.76" } });
}

describe("LoanFormModal", () => {
  it("keeps the original debt and makes the current balance editable for a running loan", () => {
    renderModal();

    expect(screen.getByLabelText(/Deuda original \(ARS\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Saldo actual \(ARS\)/)).toHaveAttribute("readonly");

    fireEvent.change(screen.getByLabelText("Cuotas ya pagas"), { target: { value: "12" } });

    expect(screen.getByLabelText(/Deuda original \(ARS\)/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Saldo actual \(ARS\)/)).not.toHaveAttribute("readonly");
    expect(
      screen.getByText(/Crédito en curso: calculamos sólo las cuotas futuras/),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Cuotas restantes/), { target: { value: "228" } });

    expect(screen.getByLabelText("Plazo total")).toHaveValue("240 cuotas");
    expect(screen.getByText("Cuota 60")).toBeInTheDocument();
  });

  it("submits a running UVA loan with both balances in UVAs", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal(onSubmit);

    fireEvent.click(screen.getByRole("radio", { name: /^UVA/ }));
    fillRunningLoan();
    fireEvent.change(screen.getByLabelText(/Deuda original \(UVA\)/), {
      target: { value: "35000" },
    });
    fireEvent.change(screen.getByLabelText(/Saldo actual \(UVA\)/), {
      target: { value: "34214,88" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        type: "hipotecario",
        entity: "Banco Galicia",
        unit: "UVA",
        paid_installments: 12,
        principal: 35000,
        current_balance: 34214.88,
        remaining_installments: 228,
        next_due_date: "2026-12-10",
        tna: 7.5,
        tea: 7.76,
        notes: "",
      }),
    );
  });

  it("allows a running loan without the optional original debt", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal(onSubmit);

    fillRunningLoan();
    fireEvent.change(screen.getByLabelText(/Saldo actual \(ARS\)/), {
      target: { value: "900000" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    const payload = onSubmit.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload).not.toHaveProperty("principal");
    expect(payload.current_balance).toBe(900000);
  });

  it("clears monetary values when switching between ARS and UVA", () => {
    renderModal();

    fillRunningLoan();
    fireEvent.change(screen.getByLabelText(/Deuda original \(ARS\)/), {
      target: { value: "35000" },
    });
    fireEvent.change(screen.getByLabelText(/Saldo actual \(ARS\)/), {
      target: { value: "34214" },
    });

    fireEvent.click(screen.getByRole("radio", { name: /^UVA/ }));

    expect(screen.getByLabelText(/Deuda original \(UVA\)/)).toHaveValue("");
    expect(screen.getByLabelText(/Saldo actual \(UVA\)/)).toHaveValue("");
    expect(
      screen.getByText(/Limpiamos los importes para que no se mezclen ARS y UVA/),
    ).toBeInTheDocument();
  });

  it("warns but does not block when the current balance exceeds the original debt", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal(onSubmit);

    fillRunningLoan();
    fireEvent.change(screen.getByLabelText(/Deuda original \(ARS\)/), {
      target: { value: "35000" },
    });
    fireEvent.change(screen.getByLabelText(/Saldo actual \(ARS\)/), {
      target: { value: "76000000" },
    });

    expect(screen.getByText(/El saldo actual supera la deuda original/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
  });

  it("does not submit an impossible date typed as dd/mm/yyyy", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    renderModal(onSubmit);

    fireEvent.change(screen.getByRole("combobox", { name: "Entidad" }), {
      target: { value: "Banco Galicia" },
    });
    fireEvent.change(screen.getByLabelText(/Deuda original \(ARS\)/), {
      target: { value: "1000000" },
    });
    fireEvent.change(screen.getByLabelText(/Plazo \(meses\)/), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(/Primer vencimiento/), {
      target: { value: "31/02/2027" },
    });
    fireEvent.change(screen.getByLabelText(/TNA \(%\)/), { target: { value: "7.5" } });
    fireEvent.change(screen.getByLabelText(/TEA \(%\)/), { target: { value: "7.76" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));

    expect(await screen.findByText("Ingresá el primer vencimiento.")).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("selects the loan type and unit from the option cards", () => {
    renderModal();

    const mortgage = screen.getByRole("radio", { name: /Hipotecario/ });
    const collateral = screen.getByRole("radio", { name: /Prendario/ });
    expect(mortgage).toHaveAttribute("aria-checked", "true");

    fireEvent.click(collateral);
    expect(collateral).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByText("Prendario").length).toBeGreaterThan(0);

    const uva = screen.getByRole("radio", { name: /^UVA/ });
    fireEvent.click(uva);
    expect(uva).toHaveAttribute("aria-checked", "true");
  });

  it("moves selection and focus across the loan type cards with the arrow keys", () => {
    renderModal();

    const mortgage = screen.getByRole("radio", { name: /Hipotecario/ });
    const collateral = screen.getByRole("radio", { name: /Prendario/ });

    mortgage.focus();
    fireEvent.keyDown(mortgage, { key: "ArrowRight" });

    expect(collateral).toHaveAttribute("aria-checked", "true");
    expect(collateral).toHaveFocus();
  });

  it("filters the entity combobox and selects with the keyboard", () => {
    renderModal();
    const input = screen.getByRole("combobox", { name: "Entidad" });

    fireEvent.focus(input);
    expect(screen.getByRole("option", { name: /Banco Nación/ })).toBeInTheDocument();

    fireEvent.change(input, { target: { value: "Gali" } });
    expect(screen.queryByRole("option", { name: /Banco Nación/ })).not.toBeInTheDocument();
    expect(screen.getByRole("option", { name: /Banco Galicia/ })).toBeInTheDocument();

    fireEvent.keyDown(input, { key: "ArrowDown" });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(input).toHaveValue("Banco Galicia");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("accepts free text for an entity that is not in the list", () => {
    renderModal();
    const input = screen.getByRole("combobox", { name: "Entidad" });

    fireEvent.change(input, { target: { value: "Cooperativa Nueva" } });

    expect(input).toHaveValue("Cooperativa Nueva");
    expect(
      screen.getByText("No encontramos coincidencias. Podés escribir el nombre igual."),
    ).toBeInTheDocument();
  });

  it("closes when the backdrop is clicked", () => {
    const onClose = vi.fn();
    render(
      <LoanFormModal
        isOpen
        onClose={onClose}
        onSubmit={vi.fn().mockResolvedValue(undefined)}
        isSaving={false}
        error={null}
      />,
    );

    const dialog = screen.getByRole("dialog", { name: "Nuevo crédito" });
    fireEvent.click(dialog.parentElement as HTMLElement);

    expect(onClose).toHaveBeenCalled();
  });

  it("focuses the first field, closes with Escape and submits a new loan payload", async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    render(
      <LoanFormModal isOpen onClose={onClose} onSubmit={onSubmit} isSaving={false} error={null} />,
    );

    const entity = screen.getByRole("combobox", { name: "Entidad" });
    await waitFor(() => expect(entity).toHaveFocus());

    fireEvent.change(entity, { target: { value: "Banco Galicia" } });
    fireEvent.change(screen.getByLabelText(/Deuda original \(ARS\)/), {
      target: { value: "1000000" },
    });
    expect(screen.getByLabelText(/Saldo actual \(ARS\)/)).toHaveValue("1.000.000,00");
    fireEvent.change(screen.getByLabelText(/Plazo \(meses\)/), { target: { value: "12" } });
    expect(screen.getByLabelText(/Primer vencimiento/)).toHaveAttribute(
      "placeholder",
      "dd/mm/yyyy",
    );
    fireEvent.change(screen.getByLabelText(/Primer vencimiento/), {
      target: { value: "10/01/2027" },
    });
    expect(screen.getByLabelText(/Primer vencimiento/)).toHaveValue("10/01/2027");
    fireEvent.change(screen.getByLabelText(/TNA \(%\)/), { target: { value: "7.5" } });
    fireEvent.change(screen.getByLabelText(/TEA \(%\)/), { target: { value: "7.76" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));

    await waitFor(() =>
      expect(onSubmit).toHaveBeenCalledWith({
        type: "hipotecario",
        entity: "Banco Galicia",
        unit: "ARS",
        paid_installments: 0,
        principal: 1_000_000,
        term_total: 12,
        first_due_date: "2027-01-10",
        tna: 7.5,
        tea: 7.76,
        notes: "",
      }),
    );

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });
});
