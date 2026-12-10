import type { Loan, LoanInstallment, LoanStatus, LoanType, LoanUnit } from "../../types/loans";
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
 * Rule B simulation with a date-aware next coupon.
 *
 * The next coupon accrues interest on the old balance until the advance date
 * and on the reduced balance after it. If the advance is due on or after the
 * coupon date, that coupon is left untouched and the reduction applies to the
 * following installments. The frontend mirrors the backend formula so the
 * simulator and the stored schedule tell the same story.
 */
export function simulatePrepayment(
  loan: Pick<
    Loan,
    "current_balance" | "tna" | "remaining_installments" | "next_due_date" | "payment"
  >,
  amountInLoanUnit: number,
  prepaymentDate: string,
  nextInstallment?: Pick<LoanInstallment, "amount" | "interest" | "capital" | "due_date">,
  futureInterest?: number,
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
    };
  }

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

  return {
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
  };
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
    fee_rate: number;
    unit: LoanUnit;
  },
  amountInLoanUnit: number,
  uvaValue: number | null,
  todayISO: string = localTodayISO(),
): PrepaymentFeeInfo {
  const thresholdInstallments = Math.ceil(loan.term_total * 0.25);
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

export interface ProjectionPoint {
  /** Absolute installment number (1-based). */
  month: number;
  balance: number;
}

export interface ProjectionSimulation {
  series: ProjectionPoint[];
  months: number;
  payoff: number;
  totalInterest: number;
  totalExtra: number;
}

/**
 * Fixed monthly extra, applied 100% to capital, keeping the original end date
 * as a ceiling. Rule B: the required installment is recalculated every month
 * on the remaining balance and remaining term.
 */
export function simulateProjection(
  loan: Pick<Loan, "current_balance" | "tna" | "remaining_installments" | "paid_installments">,
  extra: number,
): ProjectionSimulation {
  const monthlyRate = loan.tna / 100 / 12;
  const totalMonths = loan.remaining_installments;
  let balance = loan.current_balance;
  let months = 0;
  let totalInterest = 0;
  let totalExtra = 0;
  const series: ProjectionPoint[] = [
    { month: loan.paid_installments, balance: loan.current_balance },
  ];
  const safeExtra = Math.max(0, extra);

  while (balance > 0.01 && months < totalMonths) {
    const remaining = totalMonths - months;
    const required = frenchPayment(balance, loan.tna, remaining);
    const interest = balance * monthlyRate;
    const requiredCapital = Math.max(0, required - interest);
    const extraApplied = Math.min(safeExtra, Math.max(0, balance - requiredCapital));
    const capital = Math.min(balance, requiredCapital + extraApplied);
    if (capital <= 0.01 && safeExtra <= 0) break;

    balance = Math.max(0, balance - capital);
    totalInterest += interest;
    totalExtra += extraApplied;
    months += 1;
    series.push({ month: loan.paid_installments + months, balance });
  }

  return {
    series,
    months,
    payoff: loan.paid_installments + months,
    totalInterest,
    totalExtra,
  };
}

export function baselineSeries(
  loan: Pick<Loan, "current_balance" | "tna" | "remaining_installments" | "paid_installments">,
  installments?: LoanInstallment[],
): ProjectionPoint[] {
  if (installments && installments.length > 0) {
    return [
      { month: loan.paid_installments, balance: loan.current_balance },
      ...issuePoints(installments),
    ];
  }
  return simulateProjection(loan, 0).series;
}

function issuePoints(installments: LoanInstallment[]): ProjectionPoint[] {
  return [...installments]
    .sort((a, b) => a.number - b.number)
    .map((installment) => ({ month: installment.number, balance: installment.balance }));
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

/** Step used by sliders: UVA works in whole units, ARS in ten thousands. */
export function sliderStep(unit: LoanUnit): number {
  return unit === "UVA" ? 1 : 10_000;
}

export function roundToStep(value: number, step: number): number {
  if (step <= 0) return value;
  return Math.round(value / step) * step;
}
