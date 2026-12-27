import { useEffect, useState } from "react";
import { getEventExpenses } from "../../api/client";
import type { BudgetEvent } from "../../types";
import { formatMoney, formatMoneyTotals } from "../../utils/format";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import type { EventExpense } from "./eventTypes";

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
