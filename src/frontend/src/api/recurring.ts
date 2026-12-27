import { api } from "./http";
import type { InstallmentGroup, ScheduledExpense } from "../types";

// Recurring Expenses
export interface RecurringExpense {
  id: number;
  merchant_key: string;
  description: string;
  amount: number;
  currency: string;
  category_id?: number | null;
  card_id?: number | null;
  account_id?: number | null;
  frequency: string;
  next_charge_date?: string | null;
  alert_days_before: number;
  is_active: boolean;
  source: string;
  last_seen_at?: string | null;
  created_at: string;
}

export const getRecurringExpenses = (status: string = "active") =>
  api.get<RecurringExpense[]>("/recurring", { params: { status } }).then((r) => r.data);

export const getAutoDetectedRecurring = () =>
  api.get<RecurringExpense[]>("/recurring/auto-detected").then((r) => r.data);

export const updateRecurringExpense = (
  id: number,
  data: {
    amount?: number;
    frequency?: string;
    next_charge_date?: string;
    alert_days_before?: number;
    is_active?: boolean;
    category_id?: number;
  },
) => api.put<RecurringExpense>(`/recurring/${id}`, data).then((r) => r.data);

export const confirmRecurringExpense = (
  id: number,
  data?: {
    amount?: number;
    frequency?: string;
    next_charge_date?: string;
    alert_days_before?: number;
    is_active?: boolean;
    category_id?: number;
  },
) => api.post<RecurringExpense>(`/recurring/${id}/confirm`, data || {}).then((r) => r.data);

export const pauseRecurringExpense = (id: number) =>
  api.post(`/recurring/${id}/pause`).then((r) => r.data);

export const deleteRecurringExpense = (id: number) =>
  api.delete(`/recurring/${id}`).then((r) => r.data);

export const dismissAutoDetectedBanner = () =>
  api.put("/recurring/dismiss-banner").then((r) => r.data);
export const getInstallmentsDashboard = () =>
  api.get<InstallmentGroup[]>("/dashboard/installments").then((r) => r.data);

export const getInstallmentsMonthlyLoad = () =>
  api
    .get<
      {
        month: string;
        total: number;
        by_currency: Record<string, number>;
        count: number;
        is_past: boolean;
        is_current: boolean;
      }[]
    >("/dashboard/installments/monthly-load")
    .then((r) => r.data);
export const getScheduledExpenses = async (params?: {
  status?: string;
  installment_group_id?: string;
}): Promise<ScheduledExpense[]> => {
  const { data } = await api.get("/scheduled-expenses", { params });
  return data;
};

export const executeScheduledExpense = async (id: number) => {
  const { data } = await api.post(`/scheduled-expenses/${id}/execute`);
  return data;
};

export const updateScheduledExpense = async (id: number, payload: Partial<ScheduledExpense>) => {
  const { data } = await api.put(`/scheduled-expenses/${id}`, payload);
  return data;
};

export const cancelScheduledExpense = async (id: number) => {
  const { data } = await api.delete(`/scheduled-expenses/${id}`);
  return data;
};
