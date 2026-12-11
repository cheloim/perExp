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

/** TNA expressed as an effective annual rate, as a percentage. */
export function expectedTea(tna: number): number {
  return (Math.pow(1 + tna / 100 / 12, 12) - 1) * 100;
}

export interface FixedPaymentRow {
  amount: number;
  capital: number;
  interest: number;
  balance: number;
}

export interface AutoPrepaymentSimulation {
  strategy: LoanPrepaymentStrategy;
  newPayment: number;
  newInterest: number;
  remainingAfter: number;
  annulled: number;
  rows: FixedPaymentRow[];
}

const roundCents = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/**
 * Fixed-payment schedule, mirroring the backend's reduce_term plan. The client
 * only previews; the backend remains the source of truth.
 */
export function fixedPaymentRows(
  balance: number,
  annualRatePct: number,
  payment: number,
): FixedPaymentRow[] {
  const rate = annualRatePct / 100 / 12;
  let current = roundCents(balance);
  const safePayment = roundCents(payment);
  if (current <= 0 || safePayment <= 0) return [];

  const rows: FixedPaymentRow[] = [];
  while (current > 0 && rows.length < 1200) {
    const interest = roundCents(current * rate);
    // Absorb residual cents into the final row.
    if (current <= safePayment + 0.05) {
      const capital = roundCents(current);
      rows.push({
        amount: roundCents(capital + interest),
        capital,
        interest,
        balance: 0,
      });
      break;
    }
    const capital = roundCents(safePayment - interest);
    if (capital <= 0) return [];
    const applied = Math.min(capital, current);
    current = roundCents(current - applied);
    rows.push({
      amount: roundCents(applied + interest),
      capital: applied,
      interest,
      balance: current,
    });
  }
  return rows;
}

/**
 * The system chooses reduce_term when the fixed payment clears the new balance
 * in fewer installments; otherwise it keeps the term and lowers the payment.
 */
export function simulateAutoPrepayment(
  loan: Pick<Loan, "current_balance" | "tna" | "remaining_installments" | "payment">,
  newBalance: number,
): AutoPrepaymentSimulation {
  const remaining = loan.remaining_installments;
  if (newBalance <= 0.01 || remaining <= 0) {
    return {
      strategy: "reduce_term",
      newPayment: 0,
      newInterest: 0,
      remainingAfter: 0,
      annulled: remaining,
      rows: [],
    };
  }

  const rows = fixedPaymentRows(newBalance, loan.tna, loan.payment);
  if (rows.length > 0 && rows.length < remaining) {
    return {
      strategy: "reduce_term",
      newPayment: roundCents(loan.payment),
      newInterest: roundCents(rows.reduce((sum, row) => sum + row.interest, 0)),
      remainingAfter: rows.length,
      annulled: remaining - rows.length,
      rows,
    };
  }

  return {
    strategy: "reduce_installment",
    newPayment: frenchPayment(newBalance, loan.tna, remaining),
    newInterest: remainingInterest(newBalance, loan.tna, remaining),
    remainingAfter: remaining,
    annulled: 0,
    rows: [],
  };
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
