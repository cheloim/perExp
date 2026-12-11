import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import LoanPrepayment from "./LoanPrepayment";
import { makeLoan, makeUvaLoan } from "./loanFixtures";
import { formatLoanAmount, frenchPayment } from "./loanMath";

describe("LoanPrepayment", () => {
  it("shows the fee as exempt after the larger of 25% of the term and 180 days", () => {
    const loan = makeLoan();
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={3_000_000}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        isPending={false}
        todayISO="2026-12-07"
      />,
    );

    expect(screen.getByText("Exenta")).toBeInTheDocument();
    expect(
      screen.getByText(/Comisión exenta: pasaste el umbral de la cuota 6/),
    ).toBeInTheDocument();
  });

  it("falls back to lowering the installment when the amount cannot annul a cuota", async () => {
    const loan = makeLoan({ start_date: "2026-11-01" });
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={3_000_000}
        onConfirm={onConfirm}
        isPending={false}
        todayISO="2026-12-07"
      />,
    );

    expect(screen.getByText(/Comisión 3% \+ IVA/)).toBeInTheDocument();
    expect(screen.queryByText("Exenta")).not.toBeInTheDocument();

    const amount = screen.getByLabelText("Monto a adelantar");
    fireEvent.change(amount, { target: { value: "1000000" } });

    const expectedPayment = frenchPayment(9_000_000, 50, 21);
    expect(screen.getAllByText(formatLoanAmount(loan, expectedPayment)).length).toBeGreaterThan(0);
    expect(screen.getAllByText("21 cuotas").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        amount: 1_000_000,
        unit: "ARS",
        date: "2026-12-07",
      }),
    );
  });

  it("auto-selects reduce term when the amount annuls installments", async () => {
    const loan = makeLoan({
      current_balance: 10_000_000,
      payment: 1_000_000,
      tna: 0,
      remaining_installments: 12,
      term_total: 12,
      paid_installments: 0,
    });
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={0}
        onConfirm={onConfirm}
        isPending={false}
        todayISO="2026-12-07"
      />,
    );

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "5000000" },
    });

    expect(screen.getAllByText("Reducir plazo").length).toBeGreaterThan(0);
    expect(screen.getAllByText("7 cuotas anuladas").length).toBeGreaterThan(0);
    expect(screen.getAllByText("5 cuotas").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        amount: 5_000_000,
        unit: "ARS",
        date: "2026-12-07",
      }),
    );
  });

  it("switches a UVA loan between ARS and UVA", () => {
    const loan = makeUvaLoan();
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={10_000}
        onConfirm={vi.fn().mockResolvedValue(undefined)}
        isPending={false}
        todayISO="2026-12-07"
      />,
    );

    const uvaButton = screen.getByRole("button", { name: "UVA" });
    expect(uvaButton).toBeEnabled();
    fireEvent.click(uvaButton);

    expect(uvaButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Equivale a 2\./)).toBeInTheDocument();
  });
});
