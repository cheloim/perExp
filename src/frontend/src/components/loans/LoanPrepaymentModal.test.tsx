import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import LoanPrepaymentModal from "./LoanPrepaymentModal";
import { makeInstallments, makeLoan, makeUvaLoan } from "./loanFixtures";
import { frenchPayment, formatLoanAmount, simulateAutoPrepayment } from "./loanMath";

function renderModal(
  ui: Omit<Parameters<typeof LoanPrepaymentModal>[0], "isOpen" | "onClose"> & {
    onClose?: () => void;
  },
) {
  return render(<LoanPrepaymentModal isOpen onClose={ui.onClose ?? vi.fn()} {...ui} />);
}

function amortizingLoan() {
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
  const installments = makeInstallments(loan, 2);
  const next = { ...installments[0], due_date: loan.next_due_date };
  const following = { ...installments[1], due_date: "2027-02-10" };
  return { loan, next, following };
}

describe("LoanPrepaymentModal", () => {
  it("shows the fee as exempt after the larger of 25% of the term and 180 days", () => {
    const loan = makeLoan();
    renderModal({
      loan,
      futureInterest: 3_000_000,
      onConfirm: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      todayISO: "2026-12-07",
    });

    expect(screen.getByRole("dialog", { name: "Nuevo adelanto de capital" })).toBeInTheDocument();
    expect(screen.getByText("Exenta")).toBeInTheDocument();
    expect(
      screen.getByText(/Comisión exenta: pasaste el umbral de la cuota 6/),
    ).toBeInTheDocument();
  });

  it("auto-selects reduce term and does not send a strategy", async () => {
    const { loan, next, following } = amortizingLoan();
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const onClose = vi.fn();
    renderModal({
      loan,
      futureInterest: 3_000_000,
      nextInstallment: next,
      followingInstallment: following,
      onConfirm,
      onClose,
      isPending: false,
      todayISO: "2026-12-10",
    });

    expect(screen.queryByRole("button", { name: "Reducir cuota" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Reducir plazo" })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "300000" },
    });
    expect(screen.getAllByText("Reducir plazo").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        amount: 300_000,
        unit: "ARS",
        date: "2026-12-10",
      }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
  });

  it("falls back to lowering the coupon when the amount cannot annul a coupon", () => {
    const { loan, next, following } = amortizingLoan();
    renderModal({
      loan,
      futureInterest: 3_000_000,
      nextInstallment: next,
      followingInstallment: following,
      onConfirm: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      todayISO: "2026-12-10",
    });

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "10000" },
    });

    expect(screen.getAllByText("Bajar cuota").length).toBeGreaterThan(0);
  });

  it("shows the prorated interest of the next coupon", () => {
    const { loan, next, following } = amortizingLoan();
    renderModal({
      loan,
      futureInterest: 3_000_000,
      nextInstallment: next,
      followingInstallment: following,
      onConfirm: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      todayISO: "2026-12-20",
    });

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "300000" },
    });

    const expected = simulateAutoPrepayment(
      loan,
      300_000,
      "2026-12-20",
      next,
      3_000_000,
      following,
    );
    expect(screen.getByText(`Impacto en la cuota ${next.number} · 10/01/2027`)).toBeInTheDocument();
    expect(
      screen.getByText(formatLoanAmount(loan, expected.affectedCurrentInterest)),
    ).toBeInTheDocument();
    expect(
      screen.getByText(formatLoanAmount(loan, expected.affectedNewInterest)),
    ).toBeInTheDocument();
  });

  it("shows the following coupon when the advance lands on the next due date", () => {
    const { loan, next, following } = amortizingLoan();
    renderModal({
      loan,
      futureInterest: 3_000_000,
      nextInstallment: next,
      followingInstallment: following,
      onConfirm: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      todayISO: loan.next_due_date,
    });

    fireEvent.change(screen.getByLabelText("Monto a adelantar"), {
      target: { value: "300000" },
    });

    const expected = simulateAutoPrepayment(
      loan,
      300_000,
      loan.next_due_date,
      next,
      3_000_000,
      following,
    );
    expect(
      screen.getByText(`Impacto en la cuota ${following.number} · 10/02/2027`),
    ).toBeInTheDocument();
    expect(screen.getByText(/La cuota 1 del 10\/01\/2027 ya venció/)).toBeInTheDocument();
    expect(expected.affectedNewInterest).toBeLessThan(expected.affectedCurrentInterest);
    const interestBox = screen.getByText("Interés nuevo").closest("div");
    expect(
      interestBox
        ? within(interestBox).getByText(formatLoanAmount(loan, expected.affectedNewInterest))
        : null,
    ).not.toBeNull();
  });

  it("switches a UVA loan between ARS and UVA", () => {
    const loan = makeUvaLoan();
    renderModal({
      loan,
      futureInterest: 10_000,
      onConfirm: vi.fn().mockResolvedValue(undefined),
      isPending: false,
      todayISO: "2026-12-07",
    });

    const uvaButton = screen.getByRole("button", { name: "UVA" });
    expect(uvaButton).toBeEnabled();
    fireEvent.click(uvaButton);

    expect(uvaButton).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Equivale a 2\./)).toBeInTheDocument();
  });
});
