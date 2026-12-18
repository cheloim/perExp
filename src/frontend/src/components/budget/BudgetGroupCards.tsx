import { useId } from "react";
import type { BudgetOverviewGroup, BudgetOverviewResponse } from "../../types";
import { formatMoney } from "../../utils/format";
import SymbolicIcon from "../SymbolicIcon";
import ProgressBar from "../ui/ProgressBar";
import { budgetStatusFromBackend, budgetStatusForPct } from "./status";
import { formatPercentage, groupPercentage } from "./utils";

const GROUP_COLORS: Record<string, string> = {
  necesidades: "var(--color-primary)",
  gustos: "var(--color-warning)",
  ahorro: "var(--color-success)",
};

function SavingsStatus({ overview, pct }: { overview: BudgetOverviewResponse; pct: number }) {
  const { savings } = overview;
  if (savings.target <= 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
        <SymbolicIcon name="folder" size={12} />
        Sin meta
      </span>
    );
  }
  if (savings.met) {
    const label = savings.assigned > savings.target ? "Meta superada" : "Meta lograda";
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-success-text)]">
        <SymbolicIcon name="check" size={12} />
        {label}
      </span>
    );
  }
  const tone = pct >= 90 ? "text-[var(--color-warning-text)]" : "text-[var(--text-secondary)]";
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${tone}`}>
      <SymbolicIcon name={pct >= 90 ? "bell" : "chart-bar"} size={12} />
      En curso
    </span>
  );
}

function GroupCard({
  group,
  groups,
  overview,
  editable,
  onEditGroup,
  onOpenSavings,
}: {
  group: BudgetOverviewGroup;
  groups: BudgetOverviewGroup[];
  overview: BudgetOverviewResponse;
  editable: boolean;
  onEditGroup: (group: BudgetOverviewGroup) => void;
  onOpenSavings: () => void;
}) {
  const titleId = useId();
  const currency = overview.currency;
  const isSavings = group.name === "ahorro";
  const title = isSavings ? "Ahorro · 20%" : group.display_name;
  const derivedPct = groupPercentage(group, groups);
  const color = GROUP_COLORS[group.name] ?? "var(--color-primary)";

  const target = isSavings ? overview.savings.target : group.amount;
  const spent = isSavings ? overview.savings.assigned : group.spent;
  const progressPct = target > 0 ? (spent / target) * 100 : 0;
  const remaining = target - spent;
  const statusMeta = budgetStatusFromBackend(group.status);

  return (
    <article
      aria-labelledby={titleId}
      className="flex min-w-0 flex-col rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-4 shadow-[var(--shadow-sm)]"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
              style={{ backgroundColor: color }}
              aria-hidden="true"
            />
            <h2
              id={titleId}
              className="truncate text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {title}
            </h2>
          </div>
          <p className="mt-1 text-xs text-[var(--text-tertiary)]">
            {formatPercentage(derivedPct, 1)} del total
          </p>
        </div>
        {editable && (
          <button
            type="button"
            onClick={() => onEditGroup(group)}
            aria-label={`Editar monto de ${title}`}
            title={`Editar monto de ${title}`}
            className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-primary)]/10 hover:text-[var(--color-primary-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
          >
            <SymbolicIcon name="pencil" size={14} />
          </button>
        )}
      </div>

      <div className="mt-3 flex items-baseline justify-between gap-2">
        <p className="text-lg font-bold tabular-nums text-[var(--text-primary)]">
          {formatMoney(group.amount, currency)}
        </p>
        <span className="text-xs text-[var(--text-tertiary)]">{isSavings ? "meta" : "sobre"}</span>
      </div>

      <div className="mt-3">
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--text-secondary)]">
            {isSavings ? "Asignado" : "Gastado"}: {formatMoney(spent, currency)}
          </span>
          {isSavings ? (
            <SavingsStatus overview={overview} pct={progressPct} />
          ) : group.amount > 0 ? (
            <span
              className="inline-flex items-center gap-1.5 font-semibold"
              style={{ color: budgetStatusForPct(progressPct).textColor }}
            >
              <SymbolicIcon name={budgetStatusForPct(progressPct).icon} size={12} />
              {budgetStatusForPct(progressPct).label}
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-[var(--text-tertiary)]">
              <SymbolicIcon name={statusMeta.icon} size={12} />
              Sin presupuesto
            </span>
          )}
        </div>
        <ProgressBar
          className="mt-2"
          value={Math.min(progressPct, 100)}
          max={100}
          label={`${isSavings ? "Asignado" : "Gastado"} de ${title}`}
        />
        <div className="mt-1.5 flex items-center justify-between gap-2 text-xs text-[var(--text-tertiary)]">
          <span>{formatPercentage(progressPct)}</span>
          {target > 0 && (
            <span>
              {remaining >= 0
                ? `${formatMoney(remaining, currency)} restantes`
                : `${formatMoney(Math.abs(remaining), currency)} ${
                    isSavings ? "sobre la meta" : "sobre el sobre"
                  }`}
            </span>
          )}
        </div>
      </div>

      {!isSavings && (
        <p className="mt-3 text-xs text-[var(--text-tertiary)]">
          En categorías: {formatMoney(group.budgeted_categories, currency)}
          {group.unassigned > 0.01
            ? ` · Sin asignar ${formatMoney(group.unassigned, currency)}`
            : ""}
        </p>
      )}

      {isSavings && (
        <>
          <div className="mt-4 space-y-2 border-t border-[var(--border-color)] pt-3 text-sm">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Ahorro/Inversión</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(overview.savings.ahorro_inversion.assigned, currency)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                Acumulado {formatMoney(overview.savings.ahorro_inversion.accumulated, currency)}
              </p>
            </div>
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[var(--text-secondary)]">Adelantos</span>
                <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(overview.savings.adelantos.assigned, currency)}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
                Automático desde Créditos · Acumulado{" "}
                {formatMoney(overview.savings.adelantos.accumulated, currency)}
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3">
            <p className="text-xs text-[var(--text-tertiary)]">
              Acumulado:{" "}
              <strong className="text-[var(--text-primary)]">
                {formatMoney(overview.savings.accumulated, currency)}
              </strong>
            </p>
            <button
              type="button"
              onClick={onOpenSavings}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--color-primary-strong)] transition-colors hover:bg-[var(--color-primary)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
            >
              Ver detalle del 20%
              <SymbolicIcon name="chevron" size={12} />
            </button>
          </div>
        </>
      )}
    </article>
  );
}

export default function BudgetGroupCards({
  overview,
  groups,
  onEditGroup,
  onOpenSavings,
}: {
  overview: BudgetOverviewResponse;
  groups: BudgetOverviewGroup[];
  onEditGroup: (group: BudgetOverviewGroup) => void;
  onOpenSavings: () => void;
}) {
  return (
    <section aria-label="Grupos del presupuesto" className="grid grid-cols-1 gap-4 md:grid-cols-3">
      {groups.map((group) => (
        <GroupCard
          key={group.name}
          group={group}
          groups={groups}
          overview={overview}
          editable={overview.editable}
          onEditGroup={onEditGroup}
          onOpenSavings={onOpenSavings}
        />
      ))}
    </section>
  );
}
