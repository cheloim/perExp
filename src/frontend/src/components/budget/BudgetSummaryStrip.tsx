import type { BudgetOverviewResponse } from "../../types";
import { formatMoney } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import { expensePercentage, formatPercentage, savingsPercentage } from "./utils";

export default function BudgetSummaryStrip({
  overview,
  monthLabel,
}: {
  overview: BudgetOverviewResponse;
  monthLabel: string;
}) {
  const currency = overview.currency;
  const { totals, savings } = overview;
  const expensePct = expensePercentage(overview);
  const savingsPct = savingsPercentage(overview);
  const expenseBudgetLabel =
    totals.expense_budget > 0
      ? `${formatPercentage(expensePct)} de ${formatMoney(totals.expense_budget, currency)} en Necesidades + Gustos`
      : "Sin presupuesto en Necesidades ni Gustos";
  const savingsMeta =
    savings.target > 0
      ? `Meta ${formatMoney(savings.target, currency)} · ${formatPercentage(savingsPct)}` +
        (savings.met
          ? savings.assigned > savings.target
            ? " · Meta superada"
            : " · Meta lograda"
          : ` · Restan ${formatMoney(Math.max(0, savings.remaining), currency)}`)
      : "Sin meta definida";

  const items = [
    {
      label: "Gastos del mes",
      value: formatMoney(totals.expense_spent, currency),
      meta: expenseBudgetLabel,
      tone: totals.expense_remaining < 0 ? "danger" : "default",
    },
    {
      label: "20% asignado",
      value: formatMoney(savings.assigned, currency),
      meta: savingsMeta,
      tone: savings.met ? "success" : "default",
    },
    {
      label: "20% acumulado",
      value: formatMoney(savings.accumulated, currency),
      meta: `Hasta ${monthLabel}${
        savings.cutoff_month ? ` · desde ${formatMonth(savings.cutoff_month)}` : ""
      }`,
      tone: "default",
    },
  ] as const;

  const toneClass = {
    default: "text-[var(--text-primary)]",
    danger: "text-[var(--color-danger-text)]",
    success: "text-[var(--color-success-text)]",
  };

  return (
    <section aria-label="Resumen del presupuesto" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-3.5 shadow-[var(--shadow-sm)]"
        >
          <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
            {item.label}
          </span>
          <span
            className={`mt-1 block truncate text-lg font-bold tabular-nums lg:text-xl ${toneClass[item.tone]}`}
          >
            {item.value}
          </span>
          <span className="mt-1 block text-xs text-[var(--text-tertiary)]">{item.meta}</span>
        </div>
      ))}
    </section>
  );
}
