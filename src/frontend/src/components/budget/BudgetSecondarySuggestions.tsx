import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateBudgetPlan } from "../../api/client";
import type { BudgetSuggestion, Category } from "../../types";
import { formatMoney } from "../../utils/format";
import { showToast } from "../../utils/toast";
import SymbolicIcon from "../SymbolicIcon";
import { getCategoryIcon } from "../../utils/categoryIcon";
import { budgetApiErrorMessage, invalidateBudgetQueries, mapCategoryGroup } from "./utils";

export default function BudgetSecondarySuggestions({
  suggestions,
  categories,
  month,
  currency,
  editable,
}: {
  suggestions: BudgetSuggestion[];
  categories: Category[];
  month: string;
  currency: string;
  editable: boolean;
}) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const items = suggestions.filter((item) => !item.has_budget && item.suggested > 0);
  const categoryById = new Map(categories.map((category) => [category.id, category]));

  const assignMutation = useMutation({
    mutationFn: (suggestion: BudgetSuggestion) =>
      updateBudgetPlan({
        month,
        categories: [
          {
            category_id: suggestion.category_id,
            group_name: mapCategoryGroup(categoryById.get(suggestion.category_id)?.budget_group),
            amount: suggestion.suggested,
          },
        ],
      }),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast("Presupuesto asignado", "success");
    },
    onError: (error) => {
      showToast(
        budgetApiErrorMessage(
          error,
          "No se pudo asignar el presupuesto. Revisá el sobre del grupo.",
        ),
        "error",
      );
    },
  });

  if (items.length === 0) return null;

  return (
    <section
      aria-label="Sin presupuesto"
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)]"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--color-base-alt)]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <SymbolicIcon name="folder" size={16} />
          Sin presupuesto
          <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-medium text-[var(--text-tertiary)]">
            {items.length}
          </span>
        </span>
        <SymbolicIcon
          name="chevron"
          size={14}
          className={`text-[var(--text-tertiary)] transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <div className="border-t border-[var(--border-color)]">
          <p className="px-4 pt-3 text-xs text-[var(--text-tertiary)]">
            Sugerencias por promedio de los últimos meses.
          </p>
          {items.map((suggestion) => {
            const icon = getCategoryIcon(suggestion.category_name);
            return (
              <div
                key={suggestion.category_id}
                className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] px-4 py-3 last:border-b-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full"
                    style={{ backgroundColor: `${suggestion.category_color}20` }}
                  >
                    {icon ? (
                      <SymbolicIcon name={icon} size={14} />
                    ) : (
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: suggestion.category_color }}
                      />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                      {suggestion.category_name}
                    </p>
                    <p className="text-xs text-[var(--text-tertiary)]">
                      Promedio{" "}
                      {formatMoney(suggestion.avg_monthly, suggestion.currency ?? currency)}
                      /mes
                      {suggestion.months_with_data < 3 ? " · evidencia limitada" : ""}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-[var(--text-secondary)]">
                    Sugerido{" "}
                    <strong className="text-[var(--text-primary)]">
                      {formatMoney(suggestion.suggested, suggestion.currency ?? currency)}
                    </strong>
                  </span>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => assignMutation.mutate(suggestion)}
                      disabled={assignMutation.isPending}
                      className="rounded-lg px-2 py-1 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline disabled:opacity-50"
                    >
                      Asignar
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
