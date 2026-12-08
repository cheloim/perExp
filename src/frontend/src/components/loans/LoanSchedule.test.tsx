import { describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import LoanSchedule from "./LoanSchedule";
import { makeLoan, makeSchedule, makeUvaLoan } from "./loanFixtures";

describe("LoanSchedule", () => {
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

  it("shows a retry state when the schedule cannot be loaded", () => {
    const onRetry = vi.fn();
    render(<LoanSchedule loan={makeLoan()} isLoading={false} isError onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("No pudimos cargar el cronograma.");
    screen.getByRole("button", { name: "Reintentar" }).click();
    expect(onRetry).toHaveBeenCalled();
  });
});
