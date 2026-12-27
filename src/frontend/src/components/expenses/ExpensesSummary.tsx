import { Link } from "react-router-dom";
import type { Expense } from "../../types";
import { formatMoney } from "../../utils/format";

interface SummaryStats {
  total: number;
  count: number;
  avg: number;
}

interface ExpensesSummaryProps {
  expenses: Expense[];
  expenseStats: SummaryStats | undefined;
  statsFetching: boolean;
  filtersMonth: string | undefined;
  filterDateFrom: string | undefined;
  filterDateTo: string | undefined;
  monthFilter: string | undefined;
  showMobileSummary: boolean;
  onToggleMobileSummary: () => void;
}

/**
 * Stats cards for the current filter set: collapsible on mobile and always
 * visible from md up, with the link to the category analysis page.
 */
export function ExpensesSummary({
  expenses,
  expenseStats,
  statsFetching,
  filtersMonth,
  filterDateFrom,
  filterDateTo,
  monthFilter,
  showMobileSummary,
  onToggleMobileSummary,
}: ExpensesSummaryProps) {
  const arsExpenses = expenses.filter((e) => (e.currency || "ARS") === "ARS");
  const arsTotal = expenseStats?.total ?? arsExpenses.reduce((s, e) => s + e.amount, 0);
  const totalCount = expenseStats?.count ?? expenses.length;
  const avg = expenseStats?.avg ?? (arsExpenses.length > 0 ? arsTotal / arsExpenses.length : 0);
  const max = arsExpenses.length > 0 ? Math.max(...arsExpenses.map((e) => e.amount)) : 0;
  // The category analysis lives on its own page. Carry the month when
  // the active range maps to exactly one calendar month.
  const monthForLink =
    filtersMonth ??
    (filterDateFrom && filterDateTo
      ? filterDateFrom.slice(0, 7) === filterDateTo.slice(0, 7)
        ? filterDateFrom.slice(0, 7)
        : undefined
      : monthFilter);
  const statCards = (
    <div
      aria-busy={statsFetching}
      className={`grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-4 ${
        statsFetching ? "opacity-70" : ""
      }`}
    >
      <div className="card p-3">
        <p className="text-xs text-tertiary uppercase">Total ARS</p>
        <p className="text-lg font-bold text-primary">
          {expenseStats === undefined ? (
            <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
          ) : (
            formatMoney(arsTotal, "ARS")
          )}
        </p>
      </div>
      <div className="card p-3">
        <p className="text-xs text-tertiary uppercase">Gastos</p>
        <p className="text-lg font-bold text-primary">
          {expenseStats === undefined ? (
            <span className="inline-block h-5 w-10 animate-pulse rounded bg-[var(--color-base-alt)]" />
          ) : (
            totalCount
          )}
        </p>
      </div>
      <div className="card p-3">
        <p className="text-xs text-tertiary uppercase">Promedio ARS</p>
        <p className="text-lg font-bold text-primary">
          {expenseStats === undefined ? (
            <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
          ) : (
            formatMoney(avg, "ARS")
          )}
        </p>
      </div>
      <div className="card p-3">
        <p className="text-xs text-tertiary uppercase">Gasto más alto</p>
        <p className="text-lg font-bold text-primary">
          {expenseStats === undefined ? (
            <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
          ) : (
            formatMoney(max, "ARS")
          )}
        </p>
      </div>
    </div>
  );

  return (
    <>
      <div className="md:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMobileSummary}
            aria-expanded={showMobileSummary}
            className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] px-4 py-2.5 text-left shadow-[var(--shadow-sm)]"
          >
            <span className="min-w-0 truncate text-sm text-[var(--text-primary)]">
              {expenseStats === undefined ? (
                "Cargando resumen…"
              ) : (
                <>
                  <b>{totalCount}</b> gastos · <b>{formatMoney(arsTotal, "ARS")}</b> · prom.{" "}
                  {formatMoney(avg, "ARS")}
                </>
              )}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
              Resumen
              <svg
                width="12"
                height="12"
                viewBox="0 0 12 12"
                fill="none"
                aria-hidden="true"
                className={`transition-transform ${showMobileSummary ? "rotate-180" : ""}`}
              >
                <path
                  d="M3 4.5L6 7.5L9 4.5"
                  stroke="currentColor"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
          </button>
          <Link
            to={monthForLink ? `/cat-dashboard?month=${monthForLink}` : "/cat-dashboard"}
            aria-label="Ver análisis por categoría"
            title="Ver análisis por categoría"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] text-[var(--color-primary-strong)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--color-primary)]/10"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path
                d="M4 20V10M10 20V4M16 20v-7M22 20H2"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          </Link>
        </div>
        {showMobileSummary && <div className="mt-3">{statCards}</div>}
      </div>

      <div className="hidden md:block">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Resumen</h2>
          <Link
            to={monthForLink ? `/cat-dashboard?month=${monthForLink}` : "/cat-dashboard"}
            className="text-xs text-[var(--color-primary-strong)] hover:underline"
          >
            Ver análisis por categoría →
          </Link>
        </div>
        {statCards}
      </div>
    </>
  );
}
