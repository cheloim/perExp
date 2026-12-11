export type LoanType = "hipotecario" | "prendario" | "personal";
export type LoanUnit = "ARS" | "UVA";
export type LoanStatus = "active" | "paid_off" | "canceled";
export type LoanInstallmentStatus = "pending" | "paid" | "canceled";

/** A loan as returned by the API, already valued in its own unit. */
export interface Loan {
  id: number;
  user_id: number;
  user_name: string;
  type: LoanType;
  entity: string;
  unit: LoanUnit;
  principal: number | null;
  current_balance: number;
  /** ARS valuation of `current_balance`; null for ARS loans or missing UVA. */
  current_balance_ars: number | null;
  payment: number;
  /** ARS valuation of `payment`; null for ARS loans or missing UVA. */
  payment_ars: number | null;
  tna: number;
  tea: number;
  term_total: number;
  paid_installments: number;
  remaining_installments: number;
  start_date: string;
  next_due_date: string;
  status: LoanStatus;
  fee_rate: number;
  uva_value: number | null;
  uva_date: string | null;
  notes?: string | null;
  created_at?: string;
}

export interface LoanInstallment {
  id: number;
  number: number;
  due_date: string;
  amount: number;
  amount_ars: number | null;
  capital: number;
  interest: number;
  balance: number;
  status: LoanInstallmentStatus;
  paid_at: string | null;
  paid_amount: number | null;
}

export interface LoanSchedule {
  loan_id: number;
  unit: LoanUnit;
  uva_value: number | null;
  uva_date: string | null;
  installments: LoanInstallment[];
}

export interface LoanCreate {
  type: LoanType;
  entity: string;
  unit: LoanUnit;
  paid_installments: number;
  /** New loans. */
  principal?: number;
  term_total?: number;
  first_due_date?: string;
  /** Loans that are already running. */
  current_balance?: number;
  remaining_installments?: number;
  next_due_date?: string;
  tna: number;
  tea: number;
  fee_rate?: number;
  notes?: string;
}

export type LoanUpdate = Partial<
  Pick<
    LoanCreate,
    | "entity"
    | "current_balance"
    | "term_total"
    | "paid_installments"
    | "next_due_date"
    | "tna"
    | "tea"
    | "fee_rate"
    | "notes"
  >
>;

export interface LoanPayment {
  paid_at?: string;
  paid_amount?: number;
}

export interface LoanPrepaymentCreate {
  amount: number;
  unit: LoanUnit;
  date: string;
  notes?: string;
}

export type LoanPrepaymentStrategy = "reduce_installment" | "reduce_term";

export interface LoanPrepaymentImpact {
  balance_before: number;
  balance_after: number;
  payment_before: number;
  payment_after: number;
  next_interest_before: number;
  next_interest_after: number;
  interest_saved_next_period: number;
  remaining_installments_before: number;
  remaining_installments_after: number;
  total_interest_saved: number;
  uva_value?: number | null;
}

export interface LoanPrepayment {
  id: number;
  loan_id: number;
  date: string;
  amount: number;
  amount_ars: number | null;
  fee: number;
  strategy: LoanPrepaymentStrategy;
  impact?: LoanPrepaymentImpact | null;
  notes?: string | null;
  created_at?: string;
}

export interface LoanPrepaymentResult {
  loan: Loan;
  prepayment: LoanPrepayment;
  installments?: LoanInstallment[];
}

export interface LoanCancel {
  date?: string;
  notes?: string;
}

export interface UvaRate {
  date: string;
  value: number;
  source: string;
  fetched_at: string;
}
