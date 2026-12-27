import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Expense } from "../types";
import { formatMoney } from "../utils/format";

function selectionSummary(selected: Expense[]): string {
  const totals = new Map<string, number>();
  for (const expense of selected) {
    const currency = expense.currency || "ARS";
    totals.set(currency, (totals.get(currency) ?? 0) + expense.amount);
  }
  return [...totals.entries()].map(([currency, total]) => formatMoney(total, currency)).join(" + ");
}

/**
 * Multi-row selection for the expenses table: row toggles, shift-range select,
 * select-all, Escape to clear, and a reset whenever the filter set changes.
 */
export function useExpenseSelection({
  expenses,
  sortedExpenses,
  filterKey,
}: {
  /** Rows loaded under the current filters, as returned by the list query. */
  expenses: Expense[];
  /** Rows in the order the table renders them. */
  sortedExpenses: Expense[];
  filterKey: string;
}) {
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const lastSelectedRef = useRef<number | null>(null);

  const selectedExpenses = useMemo(
    () => sortedExpenses.filter((expense) => selectedIds.has(expense.id)),
    [sortedExpenses, selectedIds],
  );

  const selectedCount = selectedExpenses.length;
  const selectedSummary = useMemo(() => selectionSummary(selectedExpenses), [selectedExpenses]);
  const allVisibleSelected =
    sortedExpenses.length > 0 && sortedExpenses.every((expense) => selectedIds.has(expense.id));
  const someVisibleSelected = !allVisibleSelected && selectedCount > 0;

  // A selection only makes sense against the rows the user is looking at.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterKey]);

  // Escape clears the selection, except while a text field has focus.
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      const typingField =
        target instanceof HTMLInputElement &&
        !["checkbox", "radio", "button", "submit"].includes(target.type);
      if (typingField || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT") {
        return;
      }
      if (target?.isContentEditable) return;
      setSelectedIds(new Set());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedIds.size]);

  const toggleRowSelection = useCallback(
    (id: number, shiftKey: boolean) => {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        const anchor = lastSelectedRef.current;
        if (shiftKey && anchor != null && anchor !== id) {
          const order = sortedExpenses.map((expense) => expense.id);
          const from = order.indexOf(anchor);
          const to = order.indexOf(id);
          if (from !== -1 && to !== -1) {
            const [start, end] = from < to ? [from, to] : [to, from];
            for (let i = start; i <= end; i += 1) next.add(order[i]);
            lastSelectedRef.current = id;
            return next;
          }
        }
        if (next.has(id)) next.delete(id);
        else next.add(id);
        lastSelectedRef.current = id;
        return next;
      });
    },
    [sortedExpenses],
  );

  const setAllVisibleSelected = useCallback(
    (checked: boolean) => {
      setSelectedIds(checked ? new Set(expenses.map((expense) => expense.id)) : new Set());
    },
    [expenses],
  );

  const clearSelection = useCallback(() => setSelectedIds(new Set()), []);

  return {
    selectedIds,
    selectedExpenses,
    selectedCount,
    selectedSummary,
    allVisibleSelected,
    someVisibleSelected,
    toggleRowSelection,
    setAllVisibleSelected,
    clearSelection,
  };
}
