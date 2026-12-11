import type {
  Loan,
  LoanInstallment,
  LoanPrepaymentStrategy,
  LoanStatus,
  LoanType,
  LoanUnit,
} from "../../types/loans";
import { formatMoney } from "../../utils/money";

const UVA_FORMAT = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const UVA_FORMAT_6 = new Intl.NumberFormat("es-AR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 6,
});

export function formatUva(value: number, digits: 2 | 6 = 2): string {
  return `${(digits === 6 ? UVA_FORMAT_6 : UVA_FORMAT).format(value)} UVA`;
}

export function formatUvaNumber(value: number, digits: 2 | 6 = 2): string {
  return (digits === 6 ? UVA_FORMAT_6 : UVA_FORMAT).format(value);
}

export function formatPercent(value: number, digits = 2): string {
  return `${new Intl.NumberFormat("es-AR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value)}%`;
}

/** `10/12/2026` for compact table cells. */
export function formatDateNumeric(iso: string): string {
  if (!iso) return "—";
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

/** `10 dic 2026` for cards and summaries. */
export function formatDateShort(iso: string): string {
  if (!iso) return "—";
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

/** `diciembre de 2026` for the KPI subtitle. */
export function formatMonthYear(iso: string): string {
  if (!iso) return "—";
  const date = new Date(`${iso}T12:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat("es-AR", { month: "long", year: "numeric" }).format(date);
}

export function localTodayISO(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addMonths(iso: string, months: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1 + months, day));
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T12:00:00`);
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

export function frenchPayment(balance: number, annualRatePct: number, periods: number): number {
  if (periods <= 0 || balance <= 0) return 0;
  const monthlyRate = annualRatePct / 100 / 12;
  if (monthlyRate === 0) return balance / periods;
  return (balance * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -periods));
}

/** Future interest left on a French loan, without touching past installments. */
export function remainingInterest(balance: number, annualRatePct: number, periods: number): number {
  if (periods <= 0 || balance <= 0) return 0;
  const monthlyRate = annualRatePct / 100 / 12;
  const payment = frenchPayment(balance, annualRatePct, periods);
  let current = balance;
  let total = 0;
  for (let index = 0; index < periods; index += 1) {
    const interest = current * monthlyRate;
    total += interest;
    current = Math.max(0, current - (payment - interest));
  }
  return total;
}

export interface PrepaymentSimulation {
  strategy: LoanPrepaymentStrategy;
  currentBalance: number;
  newBalance: number;
  canceled: boolean;
  onOrAfterDueDate: boolean;
  currentAmount: number;
  currentInterest: number;
  currentCapital: number;
  newAmount: number;
  newInterest: number;
  newCapital: number;
  newBalanceAfterNext: number;
  currentTotalInterest: number;
  newTotalInterest: number;
  savings: number;
  newRemainingInstallments: number;
  newEndDate: string;
  termReduction: number;
  finalAmount: number;
  affectedNumber: number | null;
  affectedDate: string;
  affectedCurrentInterest: number;
  affectedNewInterest: number;
}

interface RemainingCoupon {
  date: string;
  amount: number;
  capital: number;
  interest: number;
}

/** Mirrors the backend reduce-term loop: fixed payment, adjusted final coupon. */
function simulateRemainingCoupons(
  balance: number,
  payment: number,
  annualRatePct: number,
  firstDueDate: string,
  maxPeriods: number,
): RemainingCoupon[] {
  const monthlyRate = annualRatePct / 100 / 12;
  const rows: RemainingCoupon[] = [];
  let current = roundMoney(balance);
  for (let index = 0; index < maxPeriods && current > 0.01; index += 1) {
    const date = addMonths(firstDueDate, index);
    const interest = roundMoney(current * monthlyRate);
    if (current + interest <= payment + 0.005) {
      rows.push({
        date,
        amount: roundMoney(current + interest),
        capital: roundMoney(current),
        interest,
      });
      current = 0;
      break;
    }
    let capital = roundMoney(payment - interest);
    if (capital <= 0) {
      capital = roundMoney(current / Math.max(1, maxPeriods - index));
    }
    capital = Math.min(capital, current);
    current = roundMoney(current - capital);
    rows.push({ date, amount: roundMoney(capital + interest), capital, interest });
  }
  if (current > 0.01 && rows.length > 0) {
    const last = rows[rows.length - 1];
    last.amount = roundMoney(last.amount + current);
    last.capital = roundMoney(last.capital + current);
  }
  return rows;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function isoDayNumber(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 86_400_000;
}

function daysBetween(from: string, to: string): number {
  return Math.max(0, isoDayNumber(to) - isoDayNumber(from));
}

/**
 * Capital-advance simulation with a date-aware next coupon.
 *
 * reduce_installment keeps the term and recalculates the coupon. reduce_term
 * keeps the current coupon as the anchor, prorates the next interest and
 * rebuilds the remaining coupons until the lower balance is cleared. If the
 * advance lands on or after the next due date, that coupon is left untouched.
 */
export function simulatePrepayment(
  loan: Pick<
    Loan,
    "current_balance" | "tna" | "remaining_installments" | "next_due_date" | "payment"
  >,
  amountInLoanUnit: number,
  prepaymentDate: string,
  nextInstallment?: Pick<
    LoanInstallment,
    "number" | "amount" | "interest" | "capital" | "due_date"
  >,
  futureInterest?: number,
  strategy: LoanPrepaymentStrategy = "reduce_term",
  followingInstallment?: Pick<LoanInstallment, "number" | "interest" | "due_date">,
): PrepaymentSimulation {
  const currentBalance = loan.current_balance;
  const newBalance = roundMoney(Math.max(0, currentBalance - amountInLoanUnit));
  const remaining = Math.max(0, loan.remaining_installments);
  const nextDueDate = nextInstallment?.due_date ?? loan.next_due_date;
  const effectiveDate = prepaymentDate || nextDueDate;
  const monthlyRate = loan.tna / 100 / 12;
  const currentAmount = nextInstallment?.amount ?? loan.payment;
  const currentInterest = nextInstallment?.interest ?? roundMoney(currentBalance * monthlyRate);
  const currentCapital = nextInstallment?.capital ?? roundMoney(currentAmount - currentInterest);
  const currentTotalInterest = roundMoney(
    futureInterest ?? remainingInterest(currentBalance, loan.tna, remaining),
  );
  const canceled = newBalance <= 0.01;
  const onOrAfterDueDate = effectiveDate >= nextDueDate;
  const periodStart = addMonths(nextDueDate, -1);
  const periodDays = daysBetween(periodStart, nextDueDate);

  if (canceled) {
    return {
      strategy,
      currentBalance,
      newBalance: 0,
      canceled: true,
      onOrAfterDueDate,
      currentAmount,
      currentInterest,
      currentCapital,
      newAmount: 0,
      newInterest: 0,
      newCapital: 0,
      newBalanceAfterNext: 0,
      currentTotalInterest,
      newTotalInterest: 0,
      savings: currentTotalInterest,
      newRemainingInstallments: 0,
      newEndDate: nextDueDate,
      termReduction: 0,
      finalAmount: 0,
      affectedNumber: nextInstallment?.number ?? null,
      affectedDate: nextDueDate,
      affectedCurrentInterest: currentInterest,
      affectedNewInterest: 0,
    };
  }

  if (strategy === "reduce_installment") {
    const newPayment = frenchPayment(newBalance, loan.tna, remaining);
    let newInterest = currentInterest;
    if (!onOrAfterDueDate && periodDays > 0) {
      if (effectiveDate <= periodStart) {
        newInterest = roundMoney(newBalance * monthlyRate);
      } else {
        const daysAfter = daysBetween(effectiveDate, nextDueDate);
        const daysBefore = Math.max(0, periodDays - daysAfter);
        newInterest = roundMoney(
          (monthlyRate * (currentBalance * daysBefore + newBalance * daysAfter)) / periodDays,
        );
      }
    }

    let newAmount = onOrAfterDueDate ? currentAmount : Math.max(newPayment, newInterest);
    let newCapital = roundMoney(Math.max(0, newAmount - newInterest));
    if (newCapital > newBalance) {
      newCapital = newBalance;
      newAmount = roundMoney(newCapital + newInterest);
    }
    newAmount = roundMoney(newAmount);
    const newBalanceAfterNext = roundMoney(Math.max(0, newBalance - newCapital));
    const newFutureInterest =
      remaining > 1 ? remainingInterest(newBalanceAfterNext, loan.tna, remaining - 1) : 0;
    const newTotalInterest = roundMoney(
      (onOrAfterDueDate ? currentInterest : newInterest) + newFutureInterest,
    );
    const affectedFollowing = onOrAfterDueDate ? followingInstallment : undefined;
    const affectedCurrentInterest = affectedFollowing?.interest ?? currentInterest;
    const affectedNewInterest = affectedFollowing
      ? roundMoney(Math.max(0, newBalance - currentCapital) * monthlyRate)
      : newInterest;

    return {
      strategy,
      currentBalance,
      newBalance,
      canceled: false,
      onOrAfterDueDate,
      currentAmount,
      currentInterest,
      currentCapital,
      newAmount,
      newInterest,
      newCapital,
      newBalanceAfterNext,
      currentTotalInterest,
      newTotalInterest,
      savings: roundMoney(Math.max(0, currentTotalInterest - newTotalInterest)),
      newRemainingInstallments: remaining,
      newEndDate: addMonths(nextDueDate, Math.max(0, remaining - 1)),
      termReduction: 0,
      finalAmount: newAmount,
      affectedNumber: affectedFollowing?.number ?? nextInstallment?.number ?? null,
      affectedDate: affectedFollowing?.due_date ?? nextDueDate,
      affectedCurrentInterest,
      affectedNewInterest,
    };
  }

  let newInterest = currentInterest;
  let newCapital = currentCapital;
  let newAmount = currentAmount;
  let balanceAfterNext: number;
  let futureRows: RemainingCoupon[] = [];

  if (onOrAfterDueDate) {
    if (newBalance <= currentCapital + 0.005) {
      newCapital = roundMoney(newBalance);
      newAmount = roundMoney(newCapital + currentInterest);
      balanceAfterNext = 0;
    } else {
      balanceAfterNext = roundMoney(newBalance - currentCapital);
      futureRows = simulateRemainingCoupons(
        balanceAfterNext,
        currentAmount,
        loan.tna,
        addMonths(nextDueDate, 1),
        Math.max(0, remaining - 1),
      );
    }
  } else {
    if (effectiveDate <= periodStart) {
      newInterest = roundMoney(newBalance * monthlyRate);
    } else if (periodDays > 0) {
      const daysAfter = daysBetween(effectiveDate, nextDueDate);
      const daysBefore = Math.max(0, periodDays - daysAfter);
      newInterest = roundMoney(
        (monthlyRate * (currentBalance * daysBefore + newBalance * daysAfter)) / periodDays,
      );
    }
    if (newBalance + newInterest <= currentAmount + 0.005) {
      newCapital = roundMoney(newBalance);
      newAmount = roundMoney(newCapital + newInterest);
      balanceAfterNext = 0;
    } else {
      newCapital = roundMoney(Math.min(newBalance, currentAmount - newInterest));
      newAmount = roundMoney(newCapital + newInterest);
      balanceAfterNext = roundMoney(newBalance - newCapital);
      futureRows = simulateRemainingCoupons(
        balanceAfterNext,
        currentAmount,
        loan.tna,
        addMonths(nextDueDate, 1),
        Math.max(0, remaining - 1),
      );
    }
  }

  if (balanceAfterNext > 0.01 && futureRows.length === 0) {
    // Same safety net as the backend: a lower balance cannot need more coupons,
    // so the last active coupon absorbs the remainder.
    newCapital = roundMoney(newCapital + balanceAfterNext);
    newAmount = roundMoney(newAmount + balanceAfterNext);
    balanceAfterNext = 0;
  }
  const newRemainingInstallments = balanceAfterNext <= 0.01 ? 1 : 1 + futureRows.length;
  const newEndDate = futureRows.length > 0 ? futureRows[futureRows.length - 1].date : nextDueDate;
  const futureInterestTotal = futureRows.reduce((total, row) => total + row.interest, 0);
  const newTotalInterest = roundMoney(newInterest + futureInterestTotal);
  const finalAmount = futureRows.length > 0 ? futureRows[futureRows.length - 1].amount : newAmount;
  const affectedFollowing = onOrAfterDueDate ? followingInstallment : undefined;
  const affectedCurrentInterest = affectedFollowing?.interest ?? currentInterest;
  const affectedNewInterest = affectedFollowing
    ? futureRows.length > 0
      ? futureRows[0].interest
      : balanceAfterNext <= 0.01
        ? 0
        : roundMoney(balanceAfterNext * monthlyRate)
    : newInterest;

  return {
    strategy,
    currentBalance,
    newBalance,
    canceled: false,
    onOrAfterDueDate,
    currentAmount,
    currentInterest,
    currentCapital,
    newAmount,
    newInterest,
    newCapital,
    newBalanceAfterNext: balanceAfterNext,
    currentTotalInterest,
    newTotalInterest,
    savings: roundMoney(Math.max(0, currentTotalInterest - newTotalInterest)),
    newRemainingInstallments,
    newEndDate,
    termReduction: Math.max(0, remaining - newRemainingInstallments),
    finalAmount,
    affectedNumber: affectedFollowing?.number ?? nextInstallment?.number ?? null,
    affectedDate: affectedFollowing?.due_date ?? nextDueDate,
    affectedCurrentInterest,
    affectedNewInterest,
  };
}

/**
 * Auto-select: reduce_term when it annuls at least one coupon, otherwise
 * reduce_installment. The backend repeats this decision with Decimal math; the
 * client only previews it.
 */
export function simulateAutoPrepayment(
  loan: Pick<
    Loan,
    "current_balance" | "tna" | "remaining_installments" | "next_due_date" | "payment"
  >,
  amountInLoanUnit: number,
  prepaymentDate: string,
  nextInstallment?: Pick<
    LoanInstallment,
    "number" | "amount" | "interest" | "capital" | "due_date"
  >,
  futureInterest?: number,
  followingInstallment?: Pick<LoanInstallment, "number" | "interest" | "due_date">,
): PrepaymentSimulation {
  const reduceTerm = simulatePrepayment(
    loan,
    amountInLoanUnit,
    prepaymentDate,
    nextInstallment,
    futureInterest,
    "reduce_term",
    followingInstallment,
  );
  if (reduceTerm.canceled || reduceTerm.termReduction > 0) {
    return reduceTerm;
  }
  return simulatePrepayment(
    loan,
    amountInLoanUnit,
    prepaymentDate,
    nextInstallment,
    futureInterest,
    "reduce_installment",
    followingInstallment,
  );
}

/** TNA expressed as an effective annual rate, as a percentage. */
export function expectedTea(tna: number): number {
  return (Math.pow(1 + tna / 100 / 12, 12) - 1) * 100;
}

export interface PrepaymentFeeInfo {
  thresholdInstallments: number;
  threshold25: string;
  threshold180: string;
  exemptDate: string;
  exempt: boolean;
  amountArs: number | null;
  fee: number | null;
}

/**
 * 3% + IVA (rate stored per loan) unless the payment happens after the later
 * of 25% of the term or 180 days from the start.
 */
export function prepaymentFeeInfo(
  loan: {
    start_date: string;
    term_total: number;
    contract_term_total?: number;
    fee_rate: number;
    unit: LoanUnit;
  },
  amountInLoanUnit: number,
  uvaValue: number | null,
  todayISO: string = localTodayISO(),
): PrepaymentFeeInfo {
  const thresholdInstallments = Math.ceil((loan.contract_term_total ?? loan.term_total) * 0.25);
  const threshold25 = addMonths(loan.start_date, thresholdInstallments);
  const threshold180 = addDays(loan.start_date, 180);
  const exemptDate = threshold25 >= threshold180 ? threshold25 : threshold180;
  const exempt = todayISO >= exemptDate;

  if (loan.unit === "UVA" && !uvaValue) {
    return {
      thresholdInstallments,
      threshold25,
      threshold180,
      exemptDate,
      exempt,
      amountArs: null,
      fee: null,
    };
  }

  const amountArs = loan.unit === "UVA" ? amountInLoanUnit * (uvaValue ?? 0) : amountInLoanUnit;
  const fee = exempt ? 0 : amountArs * loan.fee_rate;
  return {
    thresholdInstallments,
    threshold25,
    threshold180,
    exemptDate,
    exempt,
    amountArs,
    fee,
  };
}

export function toArs(loan: Loan, amount: number): number | null {
  if (loan.unit === "ARS") return amount;
  if (loan.uva_value) return amount * loan.uva_value;
  return null;
}

export function loanBalanceArs(loan: Loan): number | null {
  if (loan.unit === "ARS") return loan.current_balance;
  if (loan.current_balance_ars != null) return loan.current_balance_ars;
  return toArs(loan, loan.current_balance);
}

export function loanPaymentArs(loan: Loan): number | null {
  if (loan.unit === "ARS") return loan.payment;
  if (loan.payment_ars != null) return loan.payment_ars;
  return toArs(loan, loan.payment);
}

export const TYPE_LABEL: Record<LoanType, string> = {
  hipotecario: "Hipotecario",
  prendario: "Prendario",
  personal: "Personal",
};

export const UNIT_LABEL: Record<LoanUnit, string> = {
  ARS: "ARS",
  UVA: "UVA",
};

export const STATUS_LABEL: Record<LoanStatus, string> = {
  active: "Al día",
  paid_off: "Finalizado",
  canceled: "Cancelado",
};

export function typeLabel(type: LoanType | string): string {
  return TYPE_LABEL[type as LoanType] ?? type;
}

export function formatLoanAmount(loan: Loan, amount: number): string {
  return loan.unit === "UVA" ? formatUva(amount) : formatMoneyArs(amount);
}

export function formatLoanAmountArs(loan: Loan, amount: number): string {
  if (loan.unit === "UVA" && loan.uva_value) {
    return formatMoneyArs(amount * loan.uva_value);
  }
  return formatMoneyArs(amount);
}

export function formatMoneyArs(amount: number): string {
  return formatMoney(amount, "ARS");
}
