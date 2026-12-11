import { describe, expect, it } from "vitest";
import { makeInstallments, makeLoan } from "./loanFixtures";
import { addMonths, frenchPayment, simulatePrepayment } from "./loanMath";

function nextCoupon() {
  const loan = makeLoan();
  const next = { ...makeInstallments(loan, 1)[0], due_date: loan.next_due_date };
  return { loan, next };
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
  const following = {
    ...installments[1],
    due_date: addMonths(loan.next_due_date, 1),
  };
  return { loan, next, following };
}

describe("simulatePrepayment", () => {
  it("prorates the next coupon interest by the advance date", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(
      loan,
      1_000_000,
      "2026-12-07",
      next,
      undefined,
      "reduce_installment",
    );

    expect(result.currentInterest).toBeCloseTo(416_666.67, 2);
    expect(result.newInterest).toBeCloseTo(405_555.56, 2);
    expect(result.newInterest).toBeLessThan(result.currentInterest);
    expect(result.newBalance).toBe(9_000_000);
    expect(result.savings).toBeGreaterThan(0);
  });

  it("keeps a coupon that is already due untouched", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(
      loan,
      1_000_000,
      "2026-12-15",
      next,
      undefined,
      "reduce_installment",
    );

    expect(result.onOrAfterDueDate).toBe(true);
    expect(result.newInterest).toBe(result.currentInterest);
    expect(result.newAmount).toBe(result.currentAmount);
    expect(result.newCapital).toBe(result.currentCapital);
    expect(result.savings).toBeGreaterThan(0);
  });

  it("uses the whole new balance when the advance is before the period", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(
      loan,
      1_000_000,
      "2026-11-01",
      next,
      undefined,
      "reduce_installment",
    );

    expect(result.newInterest).toBeCloseTo(375_000, 2);
    expect(result.newInterest).toBeLessThan(result.currentInterest);
  });

  it("cancels the schedule when the advance covers the balance", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(
      loan,
      loan.current_balance,
      "2026-12-07",
      next,
      undefined,
      "reduce_installment",
    );

    expect(result.canceled).toBe(true);
    expect(result.newBalance).toBe(0);
    expect(result.newAmount).toBe(0);
    expect(result.newTotalInterest).toBe(0);
    expect(result.savings).toBe(result.currentTotalInterest);
  });
});

describe("simulatePrepayment reduce_term", () => {
  it("keeps the coupon and shortens the term", () => {
    const { loan, next } = amortizingLoan();

    const result = simulatePrepayment(loan, 300_000, "2026-12-20", next);

    expect(result.strategy).toBe("reduce_term");
    expect(result.newAmount).toBeCloseTo(result.currentAmount, 2);
    expect(result.newRemainingInstallments).toBeLessThan(loan.remaining_installments);
    expect(result.termReduction).toBeGreaterThan(0);
    expect(result.newEndDate < loan.next_due_date).toBe(false);
    expect(result.finalAmount).toBeLessThanOrEqual(result.currentAmount + 0.01);
    expect(result.newBalanceAfterNext).toBeCloseTo(result.newBalance - result.newCapital, 2);
  });

  it("keeps an already-due coupon untouched and reduces the following term", () => {
    const { loan, next } = amortizingLoan();

    const result = simulatePrepayment(loan, 300_000, loan.next_due_date, next);

    expect(result.onOrAfterDueDate).toBe(true);
    expect(result.newCapital).toBe(result.currentCapital);
    expect(result.newAmount).toBe(result.currentAmount);
    expect(result.termReduction).toBeGreaterThan(0);
  });

  it("reduce_installment keeps the term", () => {
    const { loan, next } = amortizingLoan();

    const result = simulatePrepayment(
      loan,
      300_000,
      "2026-12-20",
      next,
      undefined,
      "reduce_installment",
    );

    expect(result.strategy).toBe("reduce_installment");
    expect(result.newRemainingInstallments).toBe(loan.remaining_installments);
    expect(result.termReduction).toBe(0);
    expect(result.newAmount).toBeLessThan(result.currentAmount);
  });
});

describe("simulatePrepayment affected coupon", () => {
  it("points to the next coupon when the advance happens before its due date", () => {
    const { loan, next, following } = amortizingLoan();

    const result = simulatePrepayment(
      loan,
      300_000,
      "2026-12-20",
      next,
      undefined,
      "reduce_term",
      following,
    );

    expect(result.affectedNumber).toBe(next.number);
    expect(result.affectedDate).toBe(next.due_date);
    expect(result.affectedCurrentInterest).toBe(result.currentInterest);
    expect(result.affectedNewInterest).toBe(result.newInterest);
    expect(result.affectedNewInterest).toBeLessThan(result.affectedCurrentInterest);
  });

  it("points to the following coupon when the next one is already due", () => {
    const { loan, next, following } = amortizingLoan();

    const term = simulatePrepayment(
      loan,
      300_000,
      loan.next_due_date,
      next,
      undefined,
      "reduce_term",
      following,
    );
    const installment = simulatePrepayment(
      loan,
      300_000,
      loan.next_due_date,
      next,
      undefined,
      "reduce_installment",
      following,
    );

    expect(term.affectedNumber).toBe(following.number);
    expect(term.affectedDate).toBe(following.due_date);
    expect(term.affectedCurrentInterest).toBe(following.interest);
    expect(term.affectedNewInterest).toBeLessThan(term.affectedCurrentInterest);
    expect(installment.affectedNumber).toBe(following.number);
    expect(installment.affectedNewInterest).toBeLessThan(installment.affectedCurrentInterest);
  });
});
