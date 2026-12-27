import { api } from "./http";
import type { Expense, ExpenseCreate } from "../types";

// Expenses
export type ExpenseFilterParams = {
  category_id?: number;
  category_ids?: string;
  uncategorized?: boolean;
  month?: string;
  bank?: string;
  person?: string;
  card?: string;
  card_type?: string;
  installment?: boolean;
  account?: string;
  account_id?: number;
  date_from?: string;
  date_to?: string;
  tag_id?: number;
  untagged?: boolean;
  cuenta_id?: number;
  sin_cuenta?: boolean;
  search?: string;
  sort?: "date" | "amount" | "category";
  direction?: "asc" | "desc";
};

export const getExpenses = (params?: ExpenseFilterParams & { limit?: number; offset?: number }) =>
  api.get<Expense[]>("/expenses", { params }).then((r) => r.data);

export const getExpenseStats = (params?: ExpenseFilterParams) =>
  api
    .get<{
      total: number;
      count: number;
      avg: number;
      last_used: string | null;
    }>("/expenses/stats", { params })
    .then((r) => r.data);

export const getUncategorizedCount = () =>
  api.get<{ count: number }>("/expenses/uncategorized-count").then((r) => r.data);

export const createExpense = (data: ExpenseCreate) =>
  api.post<Expense>("/expenses", data).then((r) => r.data);

export const updateExpense = (id: number, data: Partial<ExpenseCreate>) =>
  api.put<Expense>(`/expenses/${id}`, data).then((r) => r.data);

export const deleteExpense = (id: number) => api.delete(`/expenses/${id}`).then((r) => r.data);

export const bulkDeleteExpenses = (ids: number[]) =>
  api.post("/expenses/bulk-delete", { ids }).then((r) => r.data);
export const bulkUpdateCategory = (ids: number[], category_id: number | null) =>
  api
    .post<{ updated: number }>("/expenses/bulk-category", { ids, category_id })
    .then((r) => r.data);

export const bulkUpdateFields = (
  ids: number[],
  data: {
    category_id?: number | null;
    card_id?: number | null;
    account_id?: number | null;
  },
) => api.patch<{ updated: number }>("/expenses/bulk-update", { ids, ...data }).then((r) => r.data);
