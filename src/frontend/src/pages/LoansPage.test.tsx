import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import LoansPage from "./LoansPage";
import { makeLoan, makeSchedule, makeUvaLoan } from "../components/loans/loanFixtures";

const h = vi.hoisted(() => ({
  getLoans: vi.fn(),
  getLoanSchedule: vi.fn(),
  getLoanPrepayments: vi.fn(),
  getLoanProjection: vi.fn(),
  createLoan: vi.fn(),
  createPrepayment: vi.fn(),
  payInstallment: vi.fn(),
  cancelLoan: vi.fn(),
  deleteLoan: vi.fn(),
  updatePrepayment: vi.fn(),
  deletePrepayment: vi.fn(),
}));

vi.mock("../api/loans", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../api/loans")>();
  return { ...actual, ...h };
});

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <LoansPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  const loan = makeLoan();
  h.deleteLoan.mockResolvedValue({ ok: true });
  h.updatePrepayment.mockResolvedValue({});
  h.deletePrepayment.mockResolvedValue({ ok: true });
  h.getLoanSchedule.mockResolvedValue(makeSchedule(loan));
  h.getLoanPrepayments.mockResolvedValue([]);
  h.getLoanProjection.mockResolvedValue({
    loan_id: loan.id,
    unit: loan.unit,
    uva_value: null,
    uva_date: null,
    monthly_extra: 0,
    snapshot: {
      kind: "contractual",
      source: "creation",
      confidence: "exact",
      as_of: "2026-12-10",
      warning: null,
    },
    contractual: {
      points: [{ date: "2026-12-10", balance: 10_000_000, installment: 3 }],
      end_date: "2026-12-10",
      payment: 500_000,
      total_interest: 0,
      remaining_interest: 0,
      remaining_installments: 0,
      final_installment_amount: 500_000,
    },
    actual: {
      history: [{ date: "2026-12-10", balance: 10_000_000, installment: 3 }],
      future: [{ date: "2026-12-10", balance: 10_000_000 }],
      end_date: "2026-12-10",
      payment: 500_000,
      total_interest: 0,
      remaining_interest: 0,
      remaining_installments: 0,
      final_installment_amount: 500_000,
      warning: null,
    },
    plan: null,
  });
});

describe("LoansPage query states", () => {
  it("shows a loading skeleton before the first response", () => {
    h.getLoans.mockReturnValue(new Promise(() => {}));
    renderPage();

    expect(screen.getAllByLabelText("Cargando...").length).toBeGreaterThan(0);
    expect(screen.queryByText("Sin créditos registrados")).not.toBeInTheDocument();
  });

  it("shows an error with retry", async () => {
    h.getLoans.mockRejectedValue(new Error("network"));
    renderPage();

    expect(await screen.findByRole("alert")).toHaveTextContent("No pudimos cargar los créditos.");

    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    await waitFor(() => expect(h.getLoans).toHaveBeenCalledTimes(2));
  });

  it("shows an empty state with the create action", async () => {
    h.getLoans.mockResolvedValue([]);
    renderPage();

    expect(await screen.findByText("Sin créditos registrados")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cargar mi primer crédito" }));
    expect(screen.getByRole("dialog", { name: "Nuevo crédito" })).toBeInTheDocument();
  });

  it("renders the selected loan and its schedule", async () => {
    const loan = makeLoan();
    h.getLoans.mockResolvedValue([loan]);
    renderPage();

    expect(await screen.findByText("Deuda total")).toBeInTheDocument();
    expect(screen.getAllByText("Banco Galicia").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: "Cronograma" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Adelantos de capital" })).toBeInTheDocument();
    expect(screen.queryByRole("tab", { name: "Adelanto de capital" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nuevo adelanto" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toHaveTextContent("$ 500.000,00");

    fireEvent.click(screen.getByRole("tab", { name: "Adelantos de capital" }));
    expect(await screen.findByText("Sin adelantos registrados")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Registrar adelanto" }));
    expect(screen.getByLabelText(/Fecha del adelanto/)).toBeInTheDocument();
    expect(screen.getByText("4 / 24")).toBeInTheDocument();
    expect(screen.getByText("21 cuotas restantes")).toBeInTheDocument();
    expect(screen.queryByText("Cuotas restantes")).not.toBeInTheDocument();
  });

  it("formats the prepayment impact in UVAs and ARS", async () => {
    const loan = makeUvaLoan();
    h.getLoans.mockResolvedValue([loan]);
    h.getLoanSchedule.mockResolvedValue(makeSchedule(loan));
    h.createPrepayment.mockResolvedValue({
      loan,
      prepayment: {
        id: 10,
        loan_id: loan.id,
        date: "2026-12-07",
        amount: 100,
        amount_ars: 200_000,
        fee: 0,
        strategy: "reduce_term",
        impact: {
          balance_before: 34_214.88,
          balance_after: 34_000,
          payment_before: 281.96,
          payment_after: 281.96,
          next_interest_before: 213.84,
          next_interest_after: 200.5,
          interest_saved_next_period: 12.5,
          remaining_installments_before: 228,
          remaining_installments_after: 220,
          total_interest_saved: 500,
          uva_value: 2_000,
        },
        notes: "",
        created_at: "2026-12-07T12:00:00",
      },
      installments: [],
    });

    renderPage();
    await screen.findByText("Deuda total");
    fireEvent.click(screen.getByRole("tab", { name: "Adelantos de capital" }));
    await screen.findByText("Sin adelantos registrados");
    fireEvent.click(screen.getByRole("button", { name: "Registrar adelanto" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirmar adelanto" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("12,50 UVA");
    expect(status).toHaveTextContent("25.000,00");
  });

  it("opens the projection tab with the contractual and real lines", async () => {
    const loan = makeLoan();
    h.getLoans.mockResolvedValue([loan]);
    renderPage();

    await screen.findByText("Deuda total");
    fireEvent.click(screen.getByRole("tab", { name: "Proyección" }));

    expect(await screen.findByRole("img", { name: /Evolución del saldo/ })).toBeInTheDocument();
    await waitFor(() => expect(h.getLoanProjection).toHaveBeenCalledWith(loan.id, 0));
    expect(screen.getByText("Contractual")).toBeInTheDocument();
    expect(screen.getByText("Real")).toBeInTheDocument();
  });

  it("creates a loan, invalidates the list and closes the modal", async () => {
    const loan = makeLoan();
    h.getLoans.mockResolvedValue([loan]);
    h.createLoan.mockResolvedValue(makeLoan({ id: 99 }));
    renderPage();

    await screen.findByText("Deuda total");
    fireEvent.click(screen.getByRole("button", { name: "Nuevo crédito" }));

    fireEvent.change(screen.getByLabelText("Entidad"), {
      target: { value: "Banco Galicia" },
    });
    fireEvent.change(screen.getByLabelText(/Deuda original \(ARS\)/), {
      target: { value: "1000000" },
    });
    fireEvent.change(screen.getByLabelText(/Plazo \(meses\)/), { target: { value: "12" } });
    fireEvent.change(screen.getByLabelText(/Primer vencimiento/), {
      target: { value: "10/01/2027" },
    });
    fireEvent.change(screen.getByLabelText(/TNA \(%\)/), { target: { value: "7.5" } });
    fireEvent.change(screen.getByLabelText(/TEA \(%\)/), { target: { value: "7.76" } });
    fireEvent.click(screen.getByRole("button", { name: "Crear crédito" }));

    await waitFor(() =>
      expect(h.createLoan).toHaveBeenCalledWith(
        expect.objectContaining({
          entity: "Banco Galicia",
          principal: 1_000_000,
          term_total: 12,
          tna: 7.5,
          tea: 7.76,
        }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(h.getLoans.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("edits and deletes capital advances from the history", async () => {
    const loan = makeLoan();
    const prepayment = {
      id: 10,
      loan_id: loan.id,
      date: "2026-11-05",
      amount: 100_000,
      amount_ars: 100_000,
      fee: 3_630,
      strategy: "reduce_installment",
      notes: "",
      created_at: "2026-11-05T12:00:00",
    };
    h.getLoans.mockResolvedValue([loan]);
    h.getLoanPrepayments.mockResolvedValue([prepayment]);
    h.updatePrepayment.mockResolvedValue({
      loan,
      prepayment: { ...prepayment, amount: 200_000 },
      installments: [],
    });
    renderPage();

    await screen.findByText("Deuda total");
    fireEvent.click(screen.getByRole("tab", { name: "Adelantos de capital" }));
    fireEvent.click(await screen.findByRole("button", { name: "Editar adelanto del 05/11/2026" }));
    const editDialog = await screen.findByRole("dialog", {
      name: "Editar adelanto de capital",
    });
    fireEvent.change(within(editDialog).getByLabelText("Monto a adelantar"), {
      target: { value: "200000" },
    });
    fireEvent.click(within(editDialog).getByRole("button", { name: "Guardar cambios" }));

    await waitFor(() =>
      expect(h.updatePrepayment).toHaveBeenCalledWith(
        loan.id,
        prepayment.id,
        expect.objectContaining({ amount: 200_000, unit: "ARS", date: "2026-11-05" }),
      ),
    );
    expect(
      await screen.findByText("Adelanto actualizado. Se recalcularon el saldo y el cronograma."),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Eliminar adelanto del 05/11/2026" }));
    const deleteDialog = await screen.findByRole("dialog", {
      name: "Eliminar adelanto de capital",
    });
    fireEvent.click(within(deleteDialog).getByRole("checkbox"));
    fireEvent.click(within(deleteDialog).getByRole("button", { name: "Eliminar adelanto" }));

    await waitFor(() => expect(h.deletePrepayment).toHaveBeenCalledWith(loan.id, prepayment.id));
  });

  it("deletes a loan only after the extra acknowledgement", async () => {
    const loan = makeLoan();
    h.getLoans.mockResolvedValueOnce([loan]).mockResolvedValue([]);
    renderPage();

    await screen.findByText("Deuda total");
    fireEvent.click(screen.getByRole("tab", { name: "Datos del crédito" }));
    fireEvent.click(screen.getByRole("button", { name: "Eliminar crédito" }));

    const dialog = await screen.findByRole("dialog", { name: "Eliminar crédito" });
    const confirm = within(dialog).getByRole("button", { name: "Eliminar crédito" });
    expect(confirm).toBeDisabled();
    expect(
      within(dialog).getByText(/Esta acción es permanente y no se puede deshacer/),
    ).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("checkbox"));
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);

    await waitFor(() => expect(h.deleteLoan).toHaveBeenCalledWith(loan.id));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(await screen.findByText("Crédito eliminado definitivamente.")).toBeInTheDocument();
  });
});
