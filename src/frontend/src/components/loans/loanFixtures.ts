import type { Loan, LoanInstallment, LoanSchedule, LoanUnit } from "../../types/loans";

export function makeLoan(overrides: Partial<Loan> = {}): Loan {
  return {
    id: 1,
    user_id: 12,
    user_name: "Chelo",
    type: "personal",
    entity: "Banco Galicia",
    unit: "ARS",
    principal: 12_000_000,
    current_balance: 10_000_000,
    current_balance_ars: null,
    payment: 500_000,
    payment_ars: null,
    tna: 50,
    tea: 63.21,
    term_total: 24,
    contract_term_total: 24,
    paid_installments: 3,
    remaining_installments: 21,
    start_date: "2025-01-01",
    next_due_date: "2026-12-15",
    status: "active",
    fee_rate: 0.0363,
    uva_value: null,
    uva_date: null,
    notes: "",
    created_at: "2025-01-01T12:00:00",
    ...overrides,
  };
}

export function makeUvaLoan(overrides: Partial<Loan> = {}): Loan {
  return makeLoan({
    id: 2,
    type: "hipotecario",
    entity: "Banco Nación",
    unit: "UVA",
    principal: 35_000,
    current_balance: 34_214.88,
    current_balance_ars: 76_275_242,
    payment: 281.96,
    payment_ars: 628_568,
    tna: 7.5,
    tea: 7.76,
    term_total: 240,
    contract_term_total: 240,
    paid_installments: 12,
    remaining_installments: 228,
    start_date: "2025-12-10",
    next_due_date: "2026-12-10",
    uva_value: 2_229.3,
    uva_date: "2026-12-05",
    ...overrides,
  });
}

export function makeInstallments(
  loan: Loan,
  count = 14,
  roundTo: LoanUnit = loan.unit,
): LoanInstallment[] {
  let balance = loan.current_balance;
  return Array.from({ length: count }, (_, index) => {
    const number = loan.paid_installments + index + 1;
    const interest = balance * (loan.tna / 100 / 12);
    const capital = Math.max(0, loan.payment - interest);
    balance = Math.max(0, balance - capital);
    const amount = loan.unit === "UVA" ? Number(loan.payment.toFixed(2)) : loan.payment;
    return {
      id: loan.id * 1000 + number,
      number,
      due_date: `2026-${String((index % 12) + 1).padStart(2, "0")}-10`,
      amount,
      amount_ars: roundTo === "UVA" ? Number((amount * (loan.uva_value ?? 1)).toFixed(2)) : amount,
      capital: Number(capital.toFixed(2)),
      interest: Number(interest.toFixed(2)),
      balance: Number(balance.toFixed(2)),
      status: "pending",
      paid_at: null,
      paid_amount: null,
      paid_amount_ars: null,
    };
  });
}

export function makeSchedule(loan: Loan, count = 14): LoanSchedule {
  return {
    loan_id: loan.id,
    unit: loan.unit,
    uva_value: loan.uva_value,
    uva_date: loan.uva_date,
    installments: makeInstallments(loan, count),
  };
}
