import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createBudgetEvent,
  deleteBudgetEvent,
  getEventExpenses,
  linkExpensesToEvent,
} from "../../api/client";
import type { BudgetEvent } from "../../types";
import { formatMoney, formatMoneyTotals } from "../../utils/format";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";

interface EventExpense {
  id: number;
  description: string;
  date: string;
  amount: number;
  currency: string;
  category_name?: string | null;
  linked?: boolean;
}

export function EventCard({
  event,
  currency = "ARS",
  onDelete,
  onLinkExpenses,
  onClick,
}: {
  event: BudgetEvent;
  currency?: string;
  onDelete: (id: number) => void;
  onLinkExpenses: (event: BudgetEvent) => void;
  onClick: (event: BudgetEvent) => void;
}) {
  const pct = event.total_amount > 0 ? (event.spent / event.total_amount) * 100 : 0;
  const remaining = event.total_amount - event.spent;
  const barColor =
    pct >= 100
      ? "var(--color-danger)"
      : pct >= 80
        ? "var(--color-warning)"
        : "var(--color-success)";

  return (
    <div className="card relative p-4">
      <button
        type="button"
        onClick={() => onClick(event)}
        className="w-full rounded-lg pr-10 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        <div className="mb-2">
          <h4 className="text-[15px] font-semibold text-primary">{event.name}</h4>
          <p className="text-xs text-[var(--text-tertiary)]">
            {event.start_date} — {event.end_date}
          </p>
        </div>
        <div className="mb-3 grid grid-cols-3 gap-3">
          <div className="text-center">
            <p className="adw-caption text-[var(--text-tertiary)]">PRESUPUESTO</p>
            <p className="text-sm font-bold text-primary">
              {formatMoney(event.total_amount, currency)}
            </p>
          </div>
          <div className="text-center">
            <p className="adw-caption text-[var(--text-tertiary)]">GASTADO</p>
            <p className="text-sm font-bold text-primary">{formatMoney(event.spent, currency)}</p>
          </div>
          <div className="text-center">
            <p className="adw-caption text-[var(--text-tertiary)]">RESTANTE</p>
            <p
              className={`text-sm font-bold ${
                remaining < 0
                  ? "text-[var(--color-danger-text)]"
                  : "text-[var(--color-success-text)]"
              }`}
            >
              {formatMoney(remaining, currency)}
            </p>
          </div>
        </div>
        <div className="mb-2 h-2 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${Math.min(pct, 100)}%`, backgroundColor: barColor }}
          />
        </div>
        <p className="text-sm text-[var(--text-secondary)]">
          {formatMoney(event.spent, currency)} / {formatMoney(event.total_amount, currency)}
        </p>
      </button>
      <button
        type="button"
        onClick={() => onDelete(event.id)}
        aria-label={`Eliminar evento ${event.name}`}
        className="absolute right-3 top-3 rounded p-1 text-lg text-[var(--text-tertiary)] hover:text-[var(--color-error)]"
      >
        <span aria-hidden="true">×</span>
      </button>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => onLinkExpenses(event)}
          className="flex-1 rounded-lg border border-[var(--color-primary)]/30 px-3 py-2 text-xs font-medium text-[var(--color-primary-strong)] transition-colors hover:bg-[var(--color-primary)]/10"
        >
          Vincular gastos
        </button>
      </div>
    </div>
  );
}

export function NewEventModal({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [totalAmount, setTotalAmount] = useState("");

  const createMutation = useMutation({
    mutationFn: () =>
      createBudgetEvent({
        name,
        start_date: startDate,
        end_date: endDate,
        total_amount: parseFloat(totalAmount),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["budget-events"] });
      onClose();
    },
  });

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Nuevo evento temporal"
      size="md"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="gnome-btn-secondary flex-1 text-sm">
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => createMutation.mutate()}
            disabled={!name || !startDate || !endDate || !totalAmount || createMutation.isPending}
            className="gnome-btn-primary flex-1 text-sm disabled:opacity-50"
          >
            {createMutation.isPending ? "Creando..." : "Crear"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <Field label="Nombre" required>
          <input
            type="text"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ej: Vacaciones"
            className="input w-full"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Inicio" required>
            <input
              type="date"
              value={startDate}
              onChange={(event) => setStartDate(event.target.value)}
              className="input w-full"
            />
          </Field>
          <Field label="Fin" required>
            <input
              type="date"
              value={endDate}
              onChange={(event) => setEndDate(event.target.value)}
              className="input w-full"
            />
          </Field>
        </div>
        <Field label="Presupuesto total" required>
          <input
            type="number"
            value={totalAmount}
            onChange={(event) => setTotalAmount(event.target.value)}
            className="input w-full"
          />
        </Field>
      </div>
    </Dialog>
  );
}

export function EventSidePanel({
  event,
  currency = "ARS",
  onClose,
}: {
  event: BudgetEvent;
  currency?: string;
  onClose: () => void;
}) {
  const [expenses, setExpenses] = useState<EventExpense[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getEventExpenses(event.id)
      .then((data: EventExpense[]) => {
        if (!cancelled) {
          setExpenses(data);
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setExpenses([]);
          setIsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [event.id]);

  const trapRef = useFocusTrap(true, onClose);
  const linkedExpenses = expenses.filter((expense) => expense.linked);
  const availableExpenses = expenses.filter((expense) => !expense.linked);
  const remaining = event.total_amount - event.spent;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" onClick={onClose} />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-event-title"
        className="relative w-full max-w-md overflow-y-auto border-l border-[var(--border-color)] bg-[var(--color-surface)] shadow-xl animate-slide-in"
      >
        <div className="sticky top-0 z-10 border-b border-[var(--border-color)] bg-[var(--color-surface)] px-5 py-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 id="budget-event-title" className="text-base font-semibold text-primary">
                {event.name}
              </h2>
              <p className="text-xs text-[var(--text-secondary)]">
                {event.start_date} — {event.end_date}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel del evento"
              className="flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[var(--color-base-alt)]"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path d="M18 6 6 18M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <div className="text-center">
              <p className="text-xs uppercase text-[var(--text-tertiary)]">Presupuesto</p>
              <p className="text-sm font-bold text-primary">
                {formatMoney(event.total_amount, currency)}
              </p>
            </div>
            <div className="text-center">
              <p className="text-xs uppercase text-[var(--text-tertiary)]">Gastado</p>
              <p className="text-sm font-bold text-primary">{formatMoney(event.spent, currency)}</p>
            </div>
            <div className="text-center">
              <p className="text-xs uppercase text-[var(--text-tertiary)]">Restante</p>
              <p
                className={`text-sm font-bold ${
                  remaining < 0
                    ? "text-[var(--color-danger-text)]"
                    : "text-[var(--color-success-text)]"
                }`}
              >
                {formatMoney(remaining, currency)}
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-4">
          {isLoading ? (
            <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">Cargando...</p>
          ) : (
            <>
              {linkedExpenses.length > 0 && (
                <div className="mb-4">
                  <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                    Vinculados ({linkedExpenses.length})
                  </p>
                  {linkedExpenses.map((expense) => (
                    <div
                      key={expense.id}
                      className="flex items-center justify-between border-b border-[var(--border-color)] py-2"
                    >
                      <div>
                        <p className="text-sm text-[var(--text-primary)]">{expense.description}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {expense.date} · {expense.category_name || "Sin categoría"}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-primary">
                        {formatMoney(expense.amount, expense.currency)}
                      </span>
                    </div>
                  ))}
                  <div className="flex justify-between pt-2 font-semibold">
                    <span className="text-sm text-[var(--text-secondary)]">Total</span>
                    <span className="text-sm text-primary">
                      {formatMoneyTotals(linkedExpenses)}
                    </span>
                  </div>
                </div>
              )}
              {availableExpenses.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-semibold text-[var(--text-secondary)]">
                    Disponibles ({availableExpenses.length})
                  </p>
                  {availableExpenses.map((expense) => (
                    <div
                      key={expense.id}
                      className="flex items-center justify-between border-b border-[var(--border-color)] py-2 opacity-60"
                    >
                      <div>
                        <p className="text-sm text-[var(--text-primary)]">{expense.description}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {expense.date} · {expense.category_name || "Sin categoría"}
                        </p>
                      </div>
                      <span className="text-sm text-[var(--text-secondary)]">
                        {formatMoney(expense.amount, expense.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {expenses.length === 0 && (
                <p className="py-8 text-center text-sm text-[var(--text-tertiary)]">
                  No hay gastos en este período
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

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

export function useDeleteBudgetEvent() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteBudgetEvent(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["budget-events"] }),
  });
}
