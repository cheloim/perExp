import type { BudgetEvent } from "../../types";
import { formatMoney } from "../../utils/format";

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
