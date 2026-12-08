import { describe, expect, it } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import LoanProjection from "./LoanProjection";
import { makeLoan, makeSchedule, makeUvaLoan } from "./loanFixtures";

describe("LoanProjection", () => {
  it("recomputes the payoff and savings when the monthly prepayment changes", () => {
    const loan = makeLoan();
    render(<LoanProjection loan={loan} schedule={makeSchedule(loan)} />);

    expect(screen.getByRole("img", { name: /Evolución del saldo/ })).toBeInTheDocument();

    const stat = screen.getByText("Cuotas hasta cancelar").parentElement as HTMLElement;
    fireEvent.change(screen.getByLabelText("Adelanto mensual"), { target: { value: "0" } });
    expect(stat).toHaveTextContent("24 vs 24");
    expect(stat).toHaveTextContent("sin diferencia");

    fireEvent.change(screen.getByLabelText("Ajustar adelanto mensual"), {
      target: { value: "2000000" },
    });

    expect(stat).not.toHaveTextContent("24 vs 24");
    expect(screen.getByText(/cuotas menos/)).toBeInTheDocument();
    expect(screen.getAllByText(/^\$\s/).length).toBeGreaterThan(0);
  });

  it("projects UVA loans in UVAs", () => {
    const loan = makeUvaLoan();
    render(<LoanProjection loan={loan} schedule={makeSchedule(loan)} />);

    expect(screen.getByText(/Con adelanto mensual de 100,00 UVA/)).toBeInTheDocument();
    expect(screen.getByText("Saldo (UVA)")).toBeInTheDocument();
  });

  it("ignores paid installments in the baseline and interest savings", () => {
    const loan = makeLoan();
    const schedule = makeSchedule(loan);
    const paid = {
      ...schedule.installments[0],
      id: 9999,
      number: 1,
      status: "paid" as const,
      interest: 9_999_999,
      capital: 0,
      amount: 9_999_999,
      balance: loan.current_balance,
    };
    const withPaid = { ...schedule, installments: [paid, ...schedule.installments] };

    const first = render(<LoanProjection loan={loan} schedule={schedule} />);
    const baseSavings = screen.getByText("Ahorro de intereses").parentElement?.textContent;
    first.unmount();

    render(<LoanProjection loan={loan} schedule={withPaid} />);
    expect(screen.getByText("Ahorro de intereses").parentElement?.textContent).toBe(baseSavings);
  });
});
