import { describe, expect, it } from "vitest";
import { makeInstallments, makeLoan } from "./loanFixtures";
import { simulatePrepayment } from "./loanMath";

function nextCoupon() {
  const loan = makeLoan();
  const next = { ...makeInstallments(loan, 1)[0], due_date: loan.next_due_date };
  return { loan, next };
}

describe("simulatePrepayment", () => {
  it("prorates the next coupon interest by the advance date", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(loan, 1_000_000, "2026-12-07", next);

    expect(result.currentInterest).toBeCloseTo(416_666.67, 2);
    expect(result.newInterest).toBeCloseTo(405_555.56, 2);
    expect(result.newInterest).toBeLessThan(result.currentInterest);
    expect(result.newBalance).toBe(9_000_000);
    expect(result.savings).toBeGreaterThan(0);
  });

  it("keeps a coupon that is already due untouched", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(loan, 1_000_000, "2026-12-15", next);

    expect(result.onOrAfterDueDate).toBe(true);
    expect(result.newInterest).toBe(result.currentInterest);
    expect(result.newAmount).toBe(result.currentAmount);
    expect(result.newCapital).toBe(result.currentCapital);
    expect(result.savings).toBeGreaterThan(0);
  });

  it("uses the whole new balance when the advance is before the period", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(loan, 1_000_000, "2026-11-01", next);

    expect(result.newInterest).toBeCloseTo(375_000, 2);
    expect(result.newInterest).toBeLessThan(result.currentInterest);
  });

  it("cancels the schedule when the advance covers the balance", () => {
    const { loan, next } = nextCoupon();

    const result = simulatePrepayment(loan, loan.current_balance, "2026-12-07", next);

    expect(result.canceled).toBe(true);
    expect(result.newBalance).toBe(0);
    expect(result.newAmount).toBe(0);
    expect(result.newTotalInterest).toBe(0);
    expect(result.savings).toBe(result.currentTotalInterest);
  });
});
