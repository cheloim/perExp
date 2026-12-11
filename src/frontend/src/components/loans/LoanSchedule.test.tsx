import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import LoanSchedule from "./LoanSchedule";
import { makeLoan, makeSchedule, makeUvaLoan } from "./loanFixtures";

describe("LoanSchedule", () => {
  it("only offers editing for the next pending installment", async () => {
    const loan = makeLoan();
    const schedule = makeSchedule(loan);
    const onEditNext = vi.fn().mockResolvedValue(undefined);

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        onEditNext={onEditNext}
      />,
    );

    const editButtons = screen.getAllByRole("button", { name: /Editar la cuota/ });
    expect(editButtons).toHaveLength(1);
    fireEvent.click(editButtons[0]);

    const dialog = screen.getByRole("dialog", {
      name: `Editar cuota ${loan.paid_installments + 1}`,
    });
    fireEvent.change(within(dialog).getByLabelText(/Monto de la cuota/), {
      target: { value: "900000" },
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Guardar cuota" }));

    await waitFor(() => expect(onEditNext).toHaveBeenCalledWith(900_000));
  });

  it("shows UVA columns and only values the next five installments in ARS", () => {
    const loan = makeUvaLoan();
    const schedule = makeSchedule(loan, 10);

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Cuota UVA" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "UVA REF." })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Cuota ARS est." })).toBeInTheDocument();
    expect(screen.getByText("Estimada (5 cuotas)")).toBeInTheDocument();

    const table = screen.getByRole("table");
    const row = (number: number) =>
      within(table)
        .getAllByRole("row")
        .find((item) => within(item).queryByRole("rowheader", { name: String(number) }));

    const nextRow = row(13);
    const estimateRow = row(18);
    expect(nextRow).toBeDefined();
    expect(estimateRow).toBeDefined();

    const nextCells = within(nextRow as HTMLElement).getAllByRole("cell");
    const laterCells = within(estimateRow as HTMLElement).getAllByRole("cell");

    expect(nextCells[2]).toHaveTextContent("$ 2.229,30");
    expect(nextCells[3]).not.toHaveTextContent("—");
    expect(laterCells[2]).toHaveTextContent("—");
    expect(laterCells[3]).toHaveTextContent("—");
    expect(laterCells[0]).toHaveTextContent(/\d{2}\/\d{2}\/\d{4}/);
    expect(laterCells[1]).toHaveTextContent("281,96");
  });

  it("uses the actual visible installment numbers in the range label", () => {
    const loan = makeLoan();
    const schedule = makeSchedule(loan);

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByText("Cuotas 4 a 16 de 24 · 3 pagadas")).toBeInTheDocument();
  });

  it("renders an ARS table without UVA columns", () => {
    const loan = makeLoan();
    const schedule = makeSchedule(loan, 5);

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );

    expect(screen.getByRole("columnheader", { name: "Cuota ARS" })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "UVA REF." })).not.toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: "Cuota ARS est." })).not.toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("$ 500.000,00");
  });

  it("opens the detail of a paid installment", () => {
    const loan = makeLoan({ paid_installments: 4, remaining_installments: 20 });
    const schedule = makeSchedule(loan, 5);
    const paid = schedule.installments[0];
    paid.status = "paid";
    paid.paid_at = "2026-01-10T00:00:00";
    paid.paid_amount = 500_000;
    paid.paid_amount_ars = 500_000;

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle de la cuota 5" }));

    const dialog = screen.getByRole("dialog", { name: "Cuota 5" });
    expect(within(dialog).getByText("Pagada")).toBeInTheDocument();
    expect(within(dialog).getByText("Fecha de pago")).toBeInTheDocument();
    expect(within(dialog).getAllByText("10/01/2026").length).toBeGreaterThan(0);
    expect(within(dialog).getByText("Monto pagado")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$ 500.000,00").length).toBeGreaterThan(0);
  });

  it("shows the ARS equivalent of a paid UVA installment", () => {
    const loan = makeUvaLoan({ paid_installments: 13, remaining_installments: 227 });
    const schedule = makeSchedule(loan, 3);
    const paid = schedule.installments[0];
    paid.status = "paid";
    paid.paid_at = "2026-12-10T00:00:00";
    paid.paid_amount = 281.96;
    paid.paid_amount_ars = 628_568;

    render(
      <LoanSchedule
        loan={loan}
        schedule={schedule}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Ver detalle de la cuota 14" }));

    const dialog = screen.getByRole("dialog", { name: "Cuota 14" });
    expect(within(dialog).getByText("Monto pagado en ARS")).toBeInTheDocument();
    expect(within(dialog).getAllByText("$ 628.568,00").length).toBeGreaterThan(0);
  });

  it("shows a retry state when the schedule cannot be loaded", () => {
    const onRetry = vi.fn();
    render(<LoanSchedule loan={makeLoan()} isLoading={false} isError onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar el cronograma.");
    screen.getByRole("button", { name: "Reintentar" }).click();
    expect(onRetry).toHaveBeenCalled();
  });
});
