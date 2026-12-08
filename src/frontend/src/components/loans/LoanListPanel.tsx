import { useMemo, useState } from "react";
import type { Loan, LoanType } from "../../types/loans";
import EmptyState from "../ui/EmptyState";
import FilterChip from "../ui/FilterChip";
import ProgressBar from "../ui/ProgressBar";
import {
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  formatPercent,
  formatUva,
  STATUS_LABEL,
  typeLabel,
} from "./loanMath";

interface LoanListPanelProps {
  loans: Loan[];
  selectedId: number | null;
  onSelect: (id: number) => void;
  showClosed: boolean;
  onToggleClosed: () => void;
  closedCount: number;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

type TypeFilter = "all" | LoanType;

const FILTERS: { value: TypeFilter; label: string }[] = [
  { value: "all", label: "Todos" },
  { value: "hipotecario", label: "Hipotecario" },
  { value: "prendario", label: "Prendario" },
  { value: "personal", label: "Personal" },
];

export default function LoanListPanel({
  loans,
  selectedId,
  onSelect,
  showClosed,
  onToggleClosed,
  closedCount,
}: LoanListPanelProps) {
  const [filter, setFilter] = useState<TypeFilter>("all");

  const visible = useMemo(
    () => loans.filter((loan) => filter === "all" || loan.type === filter),
    [loans, filter],
  );

  return (
    <section
      aria-labelledby="loan-list-title"
      className="card flex min-h-0 flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between gap-2 px-4 pb-1 pt-3.5">
        <h2 id="loan-list-title" className="text-sm font-semibold text-[var(--text-primary)]">
          Tus créditos
        </h2>
        <span className="text-xs font-semibold text-[var(--text-tertiary)]">
          {loans.length} {showClosed ? "cerrados" : "activos"}
        </span>
      </div>

      <div
        className="flex flex-wrap gap-1.5 px-4 pb-2 pt-1"
        role="group"
        aria-label="Filtrar créditos"
      >
        {FILTERS.map((item) => (
          <FilterChip
            key={item.value}
            selected={filter === item.value}
            onClick={() => setFilter(item.value)}
            size="sm"
          >
            {item.label}
          </FilterChip>
        ))}
      </div>

      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 pb-2">
        {visible.length === 0 ? (
          <EmptyState
            title="Sin créditos en este filtro"
            description="Probá con otro tipo o cargá un crédito nuevo."
          />
        ) : (
          visible.map((loan) => (
            <button
              key={loan.id}
              type="button"
              aria-pressed={selectedId === loan.id}
              onClick={() => onSelect(loan.id)}
              className={`w-full rounded-xl border px-3 py-2.5 text-left transition-colors ${FOCUS_RING} ${
                selectedId === loan.id
                  ? "border-[var(--color-primary-strong)] bg-[var(--color-primary)]/10"
                  : "border-[var(--border-color)] bg-[var(--color-surface)] hover:bg-[var(--color-base-alt)]"
              }`}
            >
              <div className="flex min-w-0 items-center gap-1.5">
                <TypeBadge type={loan.type} />
                <span className="min-w-0 flex-1 truncate text-xs text-[var(--text-secondary)]">
                  {loan.entity}
                </span>
                <span
                  className={`inline-flex shrink-0 items-center gap-1 text-xs font-semibold ${
                    loan.status === "active"
                      ? "text-[var(--color-success-text)]"
                      : "text-[var(--text-tertiary)]"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full ${
                      loan.status === "active"
                        ? "bg-[var(--color-success)]"
                        : "bg-[var(--text-tertiary)]"
                    }`}
                  />
                  {STATUS_LABEL[loan.status]}
                </span>
              </div>

              <p className="mt-2 truncate text-lg font-bold tracking-tight text-[var(--text-primary)] tabular-nums">
                {loan.unit === "UVA"
                  ? formatUva(loan.current_balance)
                  : formatMoneyArs(loan.current_balance)}
              </p>
              <p className="truncate text-xs text-[var(--text-tertiary)]">
                {loan.unit === "UVA"
                  ? loan.current_balance_ars != null
                    ? `${formatMoneyArs(loan.current_balance_ars)} · valor BCRA`
                    : "Sin valuación UVA"
                  : "Saldo de capital"}
              </p>

              <dl className="mt-2 grid grid-cols-3 gap-1.5">
                <div>
                  <dt className="text-xs text-[var(--text-tertiary)]">Cuota</dt>
                  <dd className="truncate text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatLoanAmount(loan, loan.payment)}
                  </dd>
                  {loan.unit === "UVA" && (
                    <dd className="truncate text-xs text-[var(--text-tertiary)] tabular-nums">
                      {loan.payment_ars ? formatMoneyArs(loan.payment_ars) : "—"}
                    </dd>
                  )}
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-tertiary)]">Restantes</dt>
                  <dd className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    {loan.remaining_installments}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-tertiary)]">TNA</dt>
                  <dd className="text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                    {formatPercent(loan.tna)}
                  </dd>
                </div>
              </dl>

              <ProgressBar
                className="mt-2"
                value={loan.paid_installments}
                max={loan.term_total}
                label={`Cuotas pagadas de ${typeLabel(loan.type)} ${loan.entity}`}
              />
              <div className="mt-1 flex justify-between gap-2 text-xs text-[var(--text-tertiary)]">
                <span>
                  {loan.paid_installments} de {loan.term_total} pagas
                </span>
                <span className="truncate">Próx. {formatDateShort(loan.next_due_date)}</span>
              </div>
            </button>
          ))
        )}
      </div>

      <div className="flex items-center justify-between gap-2 border-t border-[var(--border-color)] px-4 py-2">
        <button
          type="button"
          onClick={onToggleClosed}
          className={`text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:underline ${FOCUS_RING}`}
        >
          {showClosed ? "Ver activos" : `Ver cerrados${closedCount > 0 ? ` (${closedCount})` : ""}`}
        </button>
        <span className="text-xs text-[var(--text-tertiary)]">Sistema francés</span>
      </div>
    </section>
  );
}

function TypeBadge({ type }: { type: LoanType }) {
  const dot =
    type === "hipotecario"
      ? "bg-[var(--color-primary)]"
      : type === "prendario"
        ? "bg-[var(--gnome-purple-3)]"
        : "bg-[var(--gnome-orange-3)]";
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--color-base-alt)] px-1.5 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {typeLabel(type)}
    </span>
  );
}
