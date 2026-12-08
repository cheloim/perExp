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
});
