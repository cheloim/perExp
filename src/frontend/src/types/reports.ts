export interface ReportAnalysis {
  resume?: string;
  summary?: string;
  highlights?: string[];
  concern?: string | null;
  tip?: string;
  next_month_suggestion?: string;
  alerts?: Array<string | null>;
  flags?: Array<string | null>;
}

export interface ReportSignal {
  kind: string;
  message: string;
  category?: string | null;
  amount?: number | null;
  delta?: number | null;
  severity: number;
}

export interface ReportCategory {
  name: string;
  total: number;
  count: number;
  color: string;
}

export interface ReportTrendPoint {
  month: string;
  expenses: number;
  income: number;
}

export interface ReportComparison {
  name: string;
  current: number;
  average: number;
  delta: number;
  delta_pct: number;
  trend: "up" | "down" | "flat" | string;
  previous?: number[];
}

export interface ReportBudget {
  category_name: string;
  budget_amount: number;
  spent: number;
  percentage: number;
  status: string;
  avg_monthly?: number;
}

export interface ReportInstallment {
  date: string;
  description: string;
  amount: number;
  currency?: string;
}

export interface ReportMonthTotal {
  month: string;
  total: number;
  count: number;
}

export interface ReportNextEvent {
  date: string;
  end_date?: string | null;
  name: string;
  kind: string;
  note: string;
  suggested_category?: string | null;
  weight: number;
}

export interface ReportNextMonth {
  month: string;
  events: ReportNextEvent[];
  suggested_reserve: number | null;
  suggested_reserve_display: string | null;
}

export interface ReportLoan {
  loan_id: number;
  type: string;
  entity: string;
  unit: string;
  balance: string;
  balance_ars: string | null;
  balance_ars_raw: number | null;
  balance_raw: number;
  payment: string;
  payment_ars: string | null;
  payment_ars_raw: number | null;
  payment_raw: number;
  next_due_date: string;
  next_due_iso: string | null;
  term_total: number;
  contract_term_total?: number;
  paid_installments: number;
  remaining_installments: number;
  annulled_installments: number;
  paid_this_month: string;
  paid_this_month_raw: number;
}

export interface ReportPrepaymentImpact {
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

export interface ReportPrepayment {
  loan_id: number;
  loan_type: string;
  entity: string;
  unit: string;
  date: string;
  amount: string;
  amount_ars: string | null;
  fee: string;
  strategy: "reduce_installment" | "reduce_term" | string;
  impact: ReportPrepaymentImpact | null;
}

export interface ReportCredits {
  active_count: number;
  total_debt: number;
  total_debt_display: string;
  pending_installments: number;
  next_payment: number;
  next_payment_display: string;
  next_due_date: string | null;
  loans: ReportLoan[];
  prepayments: ReportPrepayment[];
}

export interface MonthlyReportData {
  version?: number;
  month: string;
  generated_at?: string | null;
  total_expenses: number;
  total_income: number;
  savings_rate: number;
  expense_count: number;
  mom_change: number;
  previous_total: number;
  last_year_total?: number;
  trend_history: ReportTrendPoint[];
  all_categories: ReportCategory[];
  analysis?: ReportAnalysis | null;
  novelty?: ReportSignal | null;
  signals?: ReportSignal[];
  compare_3m?: ReportComparison[];
  baseline_months?: string[];
  next_month?: ReportNextMonth;
  credits?: ReportCredits;
  future_installments?: ReportInstallment[];
  future_by_month?: ReportMonthTotal[];
  future_installments_count?: number;
  future_installments_total?: number;
  budgets?: ReportBudget[];
  budget_summary?: {
    total_budget: number;
    total_spent: number;
    total_percentage: number;
  };
}
