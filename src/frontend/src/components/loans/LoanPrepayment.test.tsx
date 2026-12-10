import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import LoanPrepayment from "./LoanPrepayment";
import { makeInstallments, makeLoan, makeUvaLoan } from "./loanFixtures";
import { formatLoanAmount, frenchPayment, simulatePrepayment } from "./loanMath";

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

  it("keeps the term and lowers the installment (rule B) with a non-exempt fee", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: "Reducir cuota" }));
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
        strategy: "reduce_installment",
      }),
    );
  });

  it("sends the selected date and shows the prorated next coupon", async () => {
    const loan = makeLoan({ start_date: "2026-11-01" });
    const nextInstallment = { ...makeInstallments(loan, 1)[0], due_date: loan.next_due_date };
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={3_000_000}
        nextInstallment={nextInstallment}
        onConfirm={onConfirm}
        isPending={false}
        todayISO="2026-12-07"
      />,
    );

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "1000000" },
    });

    const initial = simulatePrepayment(loan, 1_000_000, "2026-12-07", nextInstallment, 3_000_000);
    const breakdown = screen.getByLabelText("Detalle de la próxima cuota");
    expect(
      within(breakdown).getByText(formatLoanAmount(loan, initial.newInterest)),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Fecha del adelanto/), {
      target: { value: "30/11/2026" },
    });
    const moved = simulatePrepayment(loan, 1_000_000, "2026-11-30", nextInstallment, 3_000_000);
    expect(
      within(breakdown).getByText(formatLoanAmount(loan, moved.newInterest)),
    ).toBeInTheDocument();
    expect(moved.newInterest).not.toBe(initial.newInterest);

    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        amount: 1_000_000,
        unit: "ARS",
        date: "2026-11-30",
        strategy: "reduce_term",
      }),
    );
  });

  it("defaults to reduce_term and sends the shorter-term strategy", async () => {
    const payment = frenchPayment(1_000_000, 50, 36);
    const loan = makeLoan({
      principal: 1_000_000,
      current_balance: 1_000_000,
      payment,
      term_total: 36,
      contract_term_total: 36,
      paid_installments: 0,
      remaining_installments: 36,
      next_due_date: "2027-01-10",
    });
    const nextInstallment = { ...makeInstallments(loan, 1)[0], due_date: loan.next_due_date };
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <LoanPrepayment
        loan={loan}
        futureInterest={3_000_000}
        nextInstallment={nextInstallment}
        onConfirm={onConfirm}
        isPending={false}
        todayISO="2026-12-10"
      />,
    );

    expect(screen.getByRole("button", { name: "Reducir plazo" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "300000" },
    });

    expect(screen.getAllByText(/\d+ cuotas menos/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        amount: 300_000,
        unit: "ARS",
        date: "2026-12-10",
        strategy: "reduce_term",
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
