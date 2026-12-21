import { api } from "./http";
import type {
  Budget,
  BudgetEvent,
  BudgetGroup,
  BudgetOverviewResponse,
  BudgetPlanUpdatePayload,
  BudgetSavingsAssignment,
  BudgetSavingsAssignmentInput,
  BudgetSummaryResponse,
  BudgetSuggestion,
} from "../types";

// Budgets
export const getBudgets = () => api.get<Budget[]>("/budgets").then((r) => r.data);

export const createBudget = (data: {
  category_id: number;
  amount: number;
  alert_threshold?: number;
  alert_thresholds?: number[];
  rollover?: boolean;
}) => api.post<Budget>("/budgets", data).then((r) => r.data);

export const updateBudget = (
  id: number,
  data: {
    amount?: number;
    alert_threshold?: number;
    alert_thresholds?: number[];
    rollover?: boolean;
    is_active?: boolean;
  },
) => api.put<Budget>(`/budgets/${id}`, data).then((r) => r.data);

export const deleteBudget = (id: number) => api.delete(`/budgets/${id}`).then((r) => r.data);

export const getBudgetSummary = (month?: string) => {
  const params = month ? { month } : {};
  return api.get<BudgetSummaryResponse>("/budgets/summary", { params }).then((r) => r.data);
};

export const getBudgetSuggestions = (month?: string) => {
  const params = month ? { month } : {};
  return api
    .get<{ suggestions: BudgetSuggestion[] }>("/budgets/suggest", { params })
    .then((r) => r.data);
};

// Monthly plan overview and focused editor
export const getBudgetOverview = (month?: string) => {
  const params = month ? { month } : {};
  return api.get<BudgetOverviewResponse>("/budgets/overview", { params }).then((r) => r.data);
};

export const updateBudgetPlan = (data: BudgetPlanUpdatePayload) =>
  api.put<BudgetOverviewResponse>("/budgets/plan", data).then((r) => r.data);

// Manual savings/investment assignments (20% umbrella)
export const createSavingsAssignment = (data: BudgetSavingsAssignmentInput) =>
  api.post<BudgetSavingsAssignment>("/budgets/savings/assignments", data).then((r) => r.data);

export const updateSavingsAssignment = (id: number, data: Partial<BudgetSavingsAssignmentInput>) =>
  api.put<BudgetSavingsAssignment>(`/budgets/savings/assignments/${id}`, data).then((r) => r.data);

export const deleteSavingsAssignment = (id: number) =>
  api.delete(`/budgets/savings/assignments/${id}`).then((r) => r.data);

// Budget Groups (50/30/20)
export const getBudgetGroups = () => api.get<BudgetGroup[]>("/budgets/groups").then((r) => r.data);

export const createBudgetGroup = (data: {
  name: string;
  display_name: string;
  percentage: number;
  amount?: number;
}) => api.post<BudgetGroup>("/budgets/groups", data).then((r) => r.data);

export const updateBudgetGroup = (
  id: number,
  data: { percentage?: number; amount?: number; alert_thresholds?: number[]; is_active?: boolean },
) => api.put<BudgetGroup>(`/budgets/groups/${id}`, data).then((r) => r.data);

export const initBudgetGroups = (monthly_income: number) =>
  api
    .post<BudgetGroup[]>("/budgets/groups/init", null, { params: { monthly_income } })
    .then((r) => r.data);

// Budget Config
export const getBudgetConfig = () =>
  api.get<{ ahorro_enabled: boolean }>("/budgets/config").then((r) => r.data);

// Budget Events
export const getBudgetEvents = () => api.get<BudgetEvent[]>("/budgets/events").then((r) => r.data);

export const createBudgetEvent = (data: {
  name: string;
  start_date: string;
  end_date: string;
  total_amount: number;
  categories?: { category_id: number; amount: number }[];
}) => api.post<BudgetEvent>("/budgets/events", data).then((r) => r.data);

export const updateBudgetEvent = (
  id: number,
  data: { name?: string; total_amount?: number; is_active?: boolean },
) => api.put<BudgetEvent>(`/budgets/events/${id}`, data).then((r) => r.data);

export const deleteBudgetEvent = (id: number) =>
  api.delete(`/budgets/events/${id}`).then((r) => r.data);

// Category Group Assignment
export const updateCategoryGroup = (categoryId: number, groupName: string) =>
  api
    .put(`/budgets/category-group/${categoryId}`, null, {
      params: { group_name: groupName },
    })
    .then((r) => r.data);

export const autoAssignGroups = () =>
  api
    .post<{
      ok: boolean;
      updated: number;
      total: number;
    }>("/budgets/auto-assign-groups")
    .then((r) => r.data);

// Budget Events
export const getEventExpenses = (eventId: number) =>
  api.get(`/budgets/events/${eventId}/expenses`).then((r) => r.data);

export const linkExpensesToEvent = (eventId: number, expenseIds: number[]) =>
  api.post(`/budgets/events/${eventId}/link-expenses`, expenseIds).then((r) => r.data);
