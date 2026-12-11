import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { Loan, LoanProjection, LoanProjectionPoint } from "../../types/loans";
import LoanProjectionView from "./LoanProjection";
import { makeLoan, makeUvaLoan } from "./loanFixtures";

const h = vi.hoisted(() => ({
  getLoanProjection: vi.fn(),
}));

vi.mock("../../api/loans", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../api/loans")>();
  return { ...actual, getLoanProjection: h.getLoanProjection };
});

function renderProjection(ui: ReactElement) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

function point(
  date: string,
  balance: number,
  installment: number | null = null,
): LoanProjectionPoint {
  return { date, balance, installment };
}

function baseProjection(loan: Loan, overrides: Partial<LoanProjection> = {}): LoanProjection {
  const contractualPoints = [
    point("2026-12-10", 1_000_000, 0),
    point("2027-01-10", 900_000, 1),
    point("2027-02-10", 780_000, 2),
    point("2027-03-10", 650_000, 3),
    point("2027-04-10", 510_000, 4),
    point("2027-05-10", 360_000, 5),
    point("2027-06-10", 200_000, 6),
  ];
  return {
    loan_id: loan.id,
    unit: loan.unit,
    uva_value: loan.uva_value,
    uva_date: loan.uva_date,
    monthly_extra: 0,
    snapshot: {
      kind: "contractual",
      source: "creation",
      confidence: "exact",
      as_of: "2026-12-10",
      warning: null,
    },
    contractual: {
      points: contractualPoints,
      end_date: "2027-06-10",
      payment: 100_000,
      total_interest: 180_000,
      remaining_interest: 180_000,
      remaining_installments: 6,
      final_installment_amount: 200_000,
    },
    actual: {
      history: [contractualPoints[0]],
      future: contractualPoints,
      end_date: "2027-06-10",
      payment: 100_000,
      total_interest: 180_000,
      remaining_interest: 180_000,
      remaining_installments: 6,
      final_installment_amount: 200_000,
      warning: null,
    },
    plan: null,
    ...overrides,
  };
}

function plannedProjection(loan: Loan): LoanProjection {
  const base = baseProjection(loan);
  return {
    ...base,
    monthly_extra: 100_000,
    plan: {
      points: [
        point("2026-12-10", 1_000_000),
        point("2027-01-10", 540_000),
        point("2027-02-10", 260_000, 2),
        point("2027-03-10", 0, 3),
      ],
      end_date: "2027-03-10",
      payment: 100_000,
      total_interest: 100_000,
      remaining_interest: 40_000,
      remaining_installments: 3,
      final_installment_amount: 80_000,
    },
  };
}

describe("LoanProjection", () => {
  it("draws contractual and real as the two fixed lines and hides the plan by default", async () => {
    const loan = makeLoan();
    h.getLoanProjection.mockResolvedValue(baseProjection(loan));

    const { container } = renderProjection(<LoanProjectionView loan={loan} />);

    expect(await screen.findByRole("img", { name: /Evolución del saldo/ })).toBeInTheDocument();
    expect(screen.getByText("Contractual")).toBeInTheDocument();
    expect(screen.getByText("Real")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Adelanto mensual extra/)).not.toBeInTheDocument();
    expect(screen.getByText("Sin reducción de plazo")).toBeInTheDocument();
    await waitFor(() => expect(h.getLoanProjection).toHaveBeenCalledWith(1, 0));
    const contractual = container.querySelector('[data-series="contractual"]');
    const actual = container.querySelector('[data-series="actual"]');
    expect(contractual?.getAttribute("d")).toBeTruthy();
    expect(actual?.getAttribute("d")).toBeTruthy();
    expect(contractual?.getAttribute("d")).toBe(actual?.getAttribute("d"));
    expect(container.querySelector('[data-series="plan"]')).toBeNull();
  });

  it("expands the plan, draws a third line and keeps the real line unchanged", async () => {
    const loan = makeLoan();
    h.getLoanProjection.mockImplementation((_id: number, extra: number) =>
      Promise.resolve(extra > 0 ? plannedProjection(loan) : baseProjection(loan)),
    );

    const { container } = renderProjection(<LoanProjectionView loan={loan} />);
    await screen.findByRole("img", { name: /Evolución del saldo/ });
    const actualBefore = container.querySelector('[data-series="actual"]')?.getAttribute("d");

    fireEvent.click(screen.getByRole("button", { name: /Plan mensual/ }));
    fireEvent.click(screen.getByRole("button", { name: "Igual a la cuota" }));
    fireEvent.click(screen.getByRole("button", { name: "Aplicar plan" }));

    await waitFor(() => expect(h.getLoanProjection).toHaveBeenCalledWith(1, loan.payment));
    expect(await screen.findByText("Fin del plan")).toBeInTheDocument();
    expect(screen.getByText("Cuotas menos")).toBeInTheDocument();
    expect(container.querySelector('[data-series="plan"]')).not.toBeNull();
    expect(container.querySelector('[data-series="actual"]')?.getAttribute("d")).toBe(actualBefore);
  });

  it("shows the fallback warning", async () => {
    const loan = makeLoan();
    h.getLoanProjection.mockResolvedValue(
      baseProjection(loan, {
        snapshot: {
          kind: "contractual",
          source: "migration",
          confidence: "fallback",
          as_of: "2026-12-10",
          warning:
            "No pudimos reconstruir el cronograma desde la fecha de carga; la línea contractual arranca en la fecha de migración.",
        },
      }),
    );

    renderProjection(<LoanProjectionView loan={loan} />);

    expect(await screen.findByText(/No pudimos reconstruir el cronograma/)).toBeInTheDocument();
    expect(screen.queryByText("Contractual guardado al cargar")).not.toBeInTheDocument();
  });

  it("keeps UVA projections in UVAs", async () => {
    const loan = makeUvaLoan();
    h.getLoanProjection.mockResolvedValue(baseProjection(loan));

    renderProjection(<LoanProjectionView loan={loan} />);

    await screen.findByText("Contractual");
    expect(screen.getByText("Saldo (UVA)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Plan mensual/ }));
    expect(screen.getByLabelText(/Adelanto mensual extra \(UVA\)/)).toBeInTheDocument();
  });

  it("shows the request error with a retry action", async () => {
    const loan = makeLoan();
    h.getLoanProjection.mockRejectedValue(new Error("falló la proyección"));

    renderProjection(<LoanProjectionView loan={loan} />);

    expect(await screen.findByText(/falló la proyección/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeInTheDocument();
  });
});
