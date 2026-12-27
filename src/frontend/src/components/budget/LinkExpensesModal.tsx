import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getEventExpenses, linkExpensesToEvent } from "../../api/client";
import type { BudgetEvent } from "../../types";
import { formatMoney, formatMoneyTotals } from "../../utils/format";
import Dialog from "../ui/Dialog";
import type { EventExpense } from "./eventTypes";

export function LinkExpensesModal({ event, onClose }: { event: BudgetEvent; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ["event-expenses", event.id],
    queryFn: () => getEventExpenses(event.id) as Promise<EventExpense[]>,
  });

  const linkMutation = useMutation({
    mutationFn: () => linkExpensesToEvent(event.id, Array.from(selectedIds)),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budget-events"] });
      onClose();
    },
  });

  const toggle = (id: number) => {
    setSelectedIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={`Vincular gastos — ${event.name}`}
      description="Seleccioná los gastos que pertenecen a este evento"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1 text-sm">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => linkMutation.mutate()}
            disabled={selectedIds.size === 0 || linkMutation.isPending}
            className="gnome-btn-primary flex-1 text-sm disabled:opacity-50"
          >
            {linkMutation.isPending ? "Vinculando..." : `Vincular (${selectedIds.size})`}
          </button>
        </div>
      }
    >
      {isLoading ? (
        <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">Cargando...</p>
      ) : expenses.length === 0 ? (
        <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">
          No hay gastos en este período
        </p>
      ) : (
        <div className="max-h-60 space-y-2 overflow-y-auto">
          {expenses.map((expense) => (
            <label
              key={expense.id}
              className="flex cursor-pointer items-center gap-3 rounded-lg border border-[var(--border-color)] px-3 py-2 transition-colors hover:bg-[var(--color-base-alt)]"
            >
              <input
                type="checkbox"
                checked={selectedIds.has(expense.id)}
                onChange={() => toggle(expense.id)}
                className="h-4 w-4 rounded accent-[var(--color-primary)]"
              />
              <div className="flex-1">
                <p className="text-xs font-medium text-primary">{expense.description}</p>
                <p className="text-xs text-[var(--text-tertiary)]">
                  {expense.date} · {expense.category_name || "Sin categoría"}
                </p>
              </div>
              <span className="text-sm font-semibold text-primary">
                {formatMoney(expense.amount, expense.currency)}
              </span>
            </label>
          ))}
        </div>
      )}
      {selectedIds.size > 0 && (
        <p className="mt-3 text-center text-sm text-[var(--text-secondary)]">
          Seleccionados:{" "}
          {formatMoneyTotals(expenses.filter((expense) => selectedIds.has(expense.id)))}
        </p>
      )}
    </Dialog>
  );
}
