import type { QueryClient } from "@tanstack/react-query";
import type {
  BudgetExpenseGroupName,
  BudgetOverviewGroup,
  BudgetOverviewResponse,
  BudgetPlanGroupName,
  BudgetSummaryItem,
} from "../../types";

export const BUDGET_GROUP_ORDER: BudgetPlanGroupName[] = ["necesidades", "gustos", "ahorro"];

const GROUP_FALLBACK_NAMES: Record<BudgetPlanGroupName, string> = {
  necesidades: "Necesidades",
  gustos: "Gustos",
  ahorro: "Ahorro",
};

/** The overview always describes three groups; keep the UI safe if one is missing. */
export function normalizeBudgetGroups(
  groups: BudgetOverviewGroup[] | undefined,
): BudgetOverviewGroup[] {
  return BUDGET_GROUP_ORDER.map((name) => {
    const found = groups?.find((group) => group.name === name);
    if (found) return found;
    return {
      name,
      display_name: GROUP_FALLBACK_NAMES[name],
      amount: 0,
      percentage: 0,
      spent: 0,
      status: "no_budget",
      budgeted_categories: 0,
      unassigned: 0,
    };
  });
}

/** Categories legacy `ahorro` migrate to Gustos; the 20% has no category budgets. */
export function mapCategoryGroup(group: string | null | undefined): BudgetExpenseGroupName {
  return group === "gustos" || group === "ahorro" ? "gustos" : "necesidades";
}

export interface FlatBudgetCategory extends BudgetSummaryItem {
  category_id: number;
}

/**
 * The summary nests children under parents and parents include their children's
 * spending. Flatten to the leaf-ish rows that actually own a budget, avoiding
 * duplicate rows/double counting.
 */
export function flattenBudgetCategories(categories: BudgetSummaryItem[]): FlatBudgetCategory[] {
  const out: FlatBudgetCategory[] = [];
  const visit = (item: BudgetSummaryItem) => {
    const children = item.children ?? [];
    if (children.length === 0) {
      if (item.category_id !== null) out.push(item as FlatBudgetCategory);
      return;
    }
    const childHasBudget = children.some((child) => child.has_budget || child.budget_amount > 0);
    if ((item.has_budget || item.budget_amount > 0) && !childHasBudget) {
      if (item.category_id !== null) out.push(item as FlatBudgetCategory);
      return;
    }
    for (const child of children) visit(child);
  };
  for (const item of categories) visit(item);
  return out;
}

export function groupEnvelopeExcess(assigned: number, envelope: number): number {
  const excess = assigned - envelope;
  return excess > 0.01 ? excess : 0;
}

export function groupPercentage(group: BudgetOverviewGroup, groups: BudgetOverviewGroup[]): number {
  const total = groups.reduce((sum, item) => sum + item.amount, 0);
  return total > 0 ? (group.amount / total) * 100 : 0;
}

export function expensePercentage(overview: BudgetOverviewResponse): number {
  return overview.totals.expense_budget > 0
    ? (overview.totals.expense_spent / overview.totals.expense_budget) * 100
    : 0;
}

export function savingsPercentage(overview: BudgetOverviewResponse): number {
  const { target, assigned } = overview.savings;
  return target > 0 ? (assigned / target) * 100 : 0;
}

export function formatPercentage(value: number, fractionDigits = 0): string {
  return `${value.toFixed(fractionDigits)}%`;
}

export function todayIso(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseAlertLevels(raw: string): number[] | null {
  const levels = raw
    .split(",")
    .map((part) => Number(part.trim()))
    .filter((value) => Number.isFinite(value));
  if (levels.length < 1 || levels.length > 5 || levels.some((value) => value <= 0 || value > 200)) {
    return null;
  }
  return [...new Set(levels)].sort((a, b) => a - b).map((value) => value / 100);
}

export function invalidateBudgetQueries(queryClient: QueryClient): void {
  queryClient.invalidateQueries({ queryKey: ["budget-overview"] });
  queryClient.invalidateQueries({ queryKey: ["budget-summary"] });
  queryClient.invalidateQueries({ queryKey: ["budget-groups"] });
  queryClient.invalidateQueries({ queryKey: ["budget-suggestions"] });
  queryClient.invalidateQueries({ queryKey: ["budgets"] });
  queryClient.invalidateQueries({ queryKey: ["categories"] });
}

/** Extracts the readable `detail` returned by FastAPI for 400/409 responses. */
export function budgetApiErrorMessage(error: unknown, fallback: string): string {
  if (typeof error === "object" && error !== null) {
    const candidate = error as {
      response?: { data?: unknown };
      message?: unknown;
    };
    const data = candidate.response?.data;
    if (typeof data === "string" && data.trim()) return data;
    if (data && typeof data === "object") {
      const detail = (data as { detail?: unknown }).detail;
      if (typeof detail === "string" && detail.trim()) return detail;
      if (Array.isArray(detail)) {
        const messages = detail
          .map((entry) => {
            if (entry && typeof entry === "object" && "msg" in entry) {
              const msg = (entry as { msg?: unknown }).msg;
              return typeof msg === "string" ? msg : null;
            }
            return null;
          })
          .filter((msg): msg is string => Boolean(msg));
        if (messages.length > 0) return messages.join(". ");
      }
    }
    if (typeof candidate.message === "string" && candidate.message.trim()) {
      return candidate.message;
    }
  }
  return fallback;
}
