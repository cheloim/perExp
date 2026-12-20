import { AxiosError } from "axios";
import { api } from "./client";
import type {
  Loan,
  LoanCancel,
  LoanCreate,
  LoanPayment,
  LoanInstallmentUpdateResult,
  LoanPrepayment,
  LoanPrepaymentCreate,
  LoanPrepaymentPreview,
  LoanPrepaymentResult,
  LoanPrepaymentUpdate,
  LoanProjection,
  LoanSchedule,
  LoanUpdate,
  UvaRate,
} from "../types/loans";

/**
 * Loans client.
 *
 * Kept next to the shared axios instance instead of the generated client: the
 * curated OpenAPI contract lands after this page, and the backend already
 * serves these routes under `/api`.
 */

export const getLoans = (status?: Loan["status"]) =>
  api.get<Loan[]>("/loans", { params: status ? { status } : undefined }).then((r) => r.data);

export const createLoan = (data: LoanCreate) => api.post<Loan>("/loans", data).then((r) => r.data);

export const getLoan = (id: number) => api.get<Loan>(`/loans/${id}`).then((r) => r.data);

export const updateLoan = (id: number, data: LoanUpdate) =>
  api.put<Loan>(`/loans/${id}`, data).then((r) => r.data);

export const getLoanSchedule = (id: number) =>
  api.get<LoanSchedule>(`/loans/${id}/schedule`).then((r) => r.data);

export const getLoanProjection = (id: number, monthlyExtra = 0) =>
  api
    .get<LoanProjection>(`/loans/${id}/projection`, {
      params: monthlyExtra > 0 ? { monthly_extra: monthlyExtra } : undefined,
    })
    .then((r) => r.data);

export const payInstallment = (id: number, number: number, data: LoanPayment = {}) =>
  api.post<Loan>(`/loans/${id}/installments/${number}/pay`, data).then((r) => r.data);

export const updateNextInstallment = (id: number, amount: number) =>
  api
    .patch<LoanInstallmentUpdateResult>(`/loans/${id}/installments/next`, { amount })
    .then((r) => r.data);

export const getLoanPrepayments = (id: number) =>
  api.get<LoanPrepayment[]>(`/loans/${id}/prepayments`).then((r) => r.data);

export const createPrepayment = (id: number, data: LoanPrepaymentCreate) =>
  api.post<LoanPrepaymentResult>(`/loans/${id}/prepayments`, data).then((r) => r.data);

export const updatePrepayment = (id: number, prepaymentId: number, data: LoanPrepaymentUpdate) =>
  api
    .put<LoanPrepaymentResult>(`/loans/${id}/prepayments/${prepaymentId}`, data)
    .then((r) => r.data);

export const deletePrepayment = (id: number, prepaymentId: number) =>
  api.delete<{ ok: boolean }>(`/loans/${id}/prepayments/${prepaymentId}`).then((r) => r.data);

export const previewPrepayment = (id: number, data: LoanPrepaymentCreate) =>
  api.post<LoanPrepaymentPreview>(`/loans/${id}/prepayments/preview`, data).then((r) => r.data);

export const cancelLoan = (id: number, data: LoanCancel = {}) =>
  api.post<Loan>(`/loans/${id}/cancel`, data).then((r) => r.data);

export const deleteLoan = (id: number) =>
  api.delete<{ ok: boolean }>(`/loans/${id}`).then((r) => r.data);

export const getUvaRate = () => api.get<UvaRate>("/uva/rate").then((r) => r.data);

interface ApiErrorBody {
  detail?: string | { msg?: string }[];
}

/** Turns the backend's validation errors into one readable sentence. */
export function loanErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof AxiosError) {
    const body = error.response?.data as ApiErrorBody | undefined;
    const detail = body?.detail;
    if (typeof detail === "string" && detail.trim()) return detail;
    if (Array.isArray(detail)) {
      const messages = detail.map((item) => item.msg).filter(Boolean);
      if (messages.length > 0) return messages.join(" · ");
    }
    if (error.response?.status === 404) return "No encontramos ese crédito.";
    if (error.response?.status === 403) return "Solo el dueño puede modificar este crédito.";
    if (error.response?.status === 401) return "Tu sesión venció. Volvé a iniciar sesión.";
    if (error.response?.status === 422) return "Revisá los datos: hay valores inválidos.";
    if (error.response?.status === 503)
      return "El valor UVA no está disponible en este momento. Probá más tarde.";
    if (!error.response) return "No pudimos conectar con el servidor. Revisá tu conexión.";
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}
