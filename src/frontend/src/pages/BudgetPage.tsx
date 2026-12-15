import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  getBudgetSummary,
  getBudgetGroups,
  getBudgetEvents,
  getBudgetSuggestions,
  getBudgetConfig,
  getBudgets,
  createBudget,
  updateBudget,
  createBudgetEvent,
  deleteBudgetEvent,
  initBudgetGroups,
} from "../api/client";
import { Select } from "../components/ui/Select";
import ChartCard from "../components/ui/ChartCard";
import Dialog from "../components/ui/Dialog";
import { ConfirmDialog } from "../components/ConfirmDialog";
import Field from "../components/ui/Field";
import EmptyState from "../components/ui/EmptyState";
import PageHeader from "../components/ui/PageHeader";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import Skeleton, { SkeletonCard } from "../components/ui/Skeleton";
import SummaryBar from "../components/ui/SummaryBar";
import type { SummaryItem } from "../components/ui/SummaryBar";
import ActionMenu from "../components/ui/ActionMenu";
import SymbolicIcon from "../components/SymbolicIcon";
import type { IconName } from "../components/SymbolicIcon";
import PeriodNavigator from "../components/PeriodNavigator";
import { CurrencyInput } from "../components/ui/CurrencyInput";
import { getCategoryIcon } from "../utils/categoryIcon";
import type { BudgetGroup, BudgetEvent, BudgetSuggestion, BudgetSummaryItem } from "../types";
import { useFocusTrap } from "../hooks/useFocusTrap";
import { usePeriod } from "../hooks/usePeriod";
import { formatMonth } from "../utils/period";
import { formatMoney, formatMoneyTotals } from "../utils/format";

// ─── Category Bar with Gradient ────────────────────────────────

export interface BudgetStatusTone {
  label: string;
  icon: IconName;
  color: string;
  textColor: string;
}

/**
 * Budget health is never colour-only: every band carries a distinct label and
 * a distinct icon shape, so it survives monochrome and colour-blind rendering.
 */
export function budgetStatusForPct(pct: number): BudgetStatusTone {
  if (pct >= 100) {
    return {
      label: "Excedido",
      icon: "warning",
      color: "var(--color-danger)",
      textColor: "var(--color-danger-text)",
    };
  }
  if (pct >= 90) {
    return {
      label: "Alerta",
      icon: "bell",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  if (pct >= 80) {
    return {
      label: "Cuidado",
      icon: "eye",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  if (pct >= 60) {
    return {
      label: "Normal",
      icon: "chart-bar",
      color: "var(--color-warning)",
      textColor: "var(--color-warning-text)",
    };
  }
  return {
    label: "Bien",
    icon: "check",
    color: "var(--color-success)",
    textColor: "var(--color-success-text)",
  };
}

const BACKEND_STATUS: Record<string, { label: string; icon: IconName }> = {
  exceeded: { label: "Excedido", icon: "warning" },
  warning: { label: "Alerta", icon: "bell" },
  ok: { label: "Bien", icon: "check" },
  no_budget: { label: "Sin presupuesto", icon: "folder" },
};

export function budgetStatusFromBackend(status: string): { label: string; icon: IconName } {
  return BACKEND_STATUS[status] ?? BACKEND_STATUS.no_budget;
}

export function BudgetStatusBadge({ pct }: { pct: number }) {
  const status = budgetStatusForPct(pct);
  return (
    <span
      className="text-xs font-semibold inline-flex items-center gap-1.5"
      style={{ color: status.textColor }}
    >
      <SymbolicIcon name={status.icon} size={12} />
      {status.label}
    </span>
  );
}

function CategoryBar({
  name,
  color,
  spent,
  budget,
  avgMonthly = 0,
  monthsWithData = 3,
  currency = "ARS",
  onClick,
  onEdit,
  onSave,
}: {
  name: string;
  color: string;
  spent: number;
  budget: number;
  avgMonthly?: number;
  monthsWithData?: number;
  currency?: string;
  onClick?: () => void;
  onEdit?: () => void;
  /** When present, the visible Editar button edits the amount in place. */
  onSave?: (amount: number) => Promise<void>;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(budget > 0 ? String(budget) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const limitedEvidence = monthsWithData < 3;
  // Only hide if no budget AND no spending at all
  if (budget === 0 && spent === 0) return null;

  // Calculate remaining and percentage
  const remaining = budget > 0 ? budget - spent : 0;
  const pct = budget > 0 ? (spent / budget) * 100 : 0;

  // Status: icon + label (Adwaita tokens, no hardcoded hex, no emojis)
  const status = budget > 0 ? budgetStatusForPct(pct) : null;

  const overAvg = budget === 0 && avgMonthly > 0 && spent / avgMonthly >= 1;
  const nearAvg = budget === 0 && avgMonthly > 0 && spent / avgMonthly >= 0.8;
  const barColor =
    pct >= 100 || overAvg
      ? "var(--color-danger)"
      : pct >= 80 || nearAvg
        ? "var(--color-warning)"
        : "var(--color-success)";

  const icon = getCategoryIcon(name);
  const barPct =
    budget > 0
      ? Math.min(pct, 100)
      : avgMonthly > 0
        ? Math.min((spent / avgMonthly) * 100, 100)
        : 0;

  const startEdit = () => {
    setDraft(budget > 0 ? String(budget) : avgMonthly > 0 ? String(Math.round(avgMonthly)) : "");
    setError(null);
    setEditing(true);
  };

  const commitEdit = async () => {
    const next = Number(draft.replace(",", "."));
    if (!Number.isFinite(next) || next <= 0) {
      setError("Ingresá un monto mayor a cero. Para quitarlo, usá Eliminar.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onSave?.(next);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo guardar el límite.");
    } finally {
      setSaving(false);
    }
  };

  if (editing) {
    return (
      <div className="rounded-lg border border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5 p-3">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `${color}20` }}
          >
            {icon ? (
              <SymbolicIcon name={icon} size={14} />
            ) : (
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
            )}
          </span>
          <span className="truncate text-sm font-medium text-[var(--text-primary)]">{name}</span>
        </div>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="flex-1">
            <span className="mb-1 block text-xs font-medium text-[var(--text-secondary)]">
              Límite mensual
            </span>
            <input
              type="number"
              min={0}
              step="0.01"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") void commitEdit();
                if (event.key === "Escape") setEditing(false);
              }}
              aria-label={`Límite mensual de ${name}`}
              className="h-11 w-full rounded-md border border-[var(--border-color)] bg-[var(--color-base-container)] px-3 text-sm text-[var(--text-primary)] focus:border-[var(--color-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)]/30"
              autoFocus
            />
          </label>
          <button
            type="button"
            onClick={() => void commitEdit()}
            disabled={saving}
            className="gnome-btn-primary min-h-11 px-4 text-sm disabled:opacity-60"
          >
            {saving ? "Guardando…" : "Guardar"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            disabled={saving}
            className="gnome-btn-secondary min-h-11 px-4 text-sm disabled:opacity-60"
          >
            Cancelar
          </button>
        </div>
        {error && (
          <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="group relative rounded-lg transition-colors hover:bg-[var(--color-base-alt)]">
      <button
        type="button"
        onClick={onClick}
        className={`w-full py-3 pl-4 text-left overflow-hidden ${onEdit ? "pr-24" : "pr-4"}`}
      >
        <div className="flex items-center justify-between mb-0.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center"
              style={{ backgroundColor: `${color}20` }}
            >
              {icon ? (
                <SymbolicIcon name={icon} size={14} />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: color }} />
              )}
            </span>
            <span className="text-sm font-medium text-[var(--text-primary)] truncate">{name}</span>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {limitedEvidence && (
              <span className="text-xs font-medium px-2 py-0.5 rounded-full text-[var(--text-tertiary)] bg-[var(--color-base-alt)]">
                evidencia limitada
              </span>
            )}
            {status ? (
              <BudgetStatusBadge pct={pct} />
            ) : (
              <span className="text-xs text-[var(--text-tertiary)] italic">Sin presupuesto</span>
            )}
          </div>
        </div>
        <p className="text-sm text-[var(--text-secondary)] mb-2 ml-9">
          {budget > 0 ? (
            <>
              {remaining >= 0 ? (
                <>
                  {formatMoney(remaining, currency)} restantes de {formatMoney(budget, currency)}
                </>
              ) : (
                <span className="text-[var(--color-danger-text)]">
                  {formatMoney(Math.abs(remaining), currency)} sobre {formatMoney(budget, currency)}
                </span>
              )}
            </>
          ) : (
            <>
              {formatMoney(spent, currency)} gastados
              {limitedEvidence && " · poco historial, punto de partida"}
            </>
          )}
        </p>
        <div className="flex items-center gap-3 ml-9">
          <div className="flex-1 h-2 bg-[var(--color-base-alt)] rounded-full overflow-hidden">
            <div
              className="h-full rounded-full transition-all"
              style={{ width: `${barPct}%`, backgroundColor: barColor }}
            />
          </div>
          <span className="text-sm text-[var(--text-secondary)] whitespace-nowrap">
            <b className="text-[var(--text-primary)] font-semibold">
              {budget > 0 ? `${Math.round(pct)}%` : formatMoney(spent, currency)}
            </b>
            {avgMonthly > 0 && (
              <span className="text-[var(--text-tertiary)]">
                {" "}
                · prom {formatMoney(avgMonthly, currency)}
              </span>
            )}
          </span>
        </div>
      </button>
      {(onSave || onEdit) && (
        <button
          type="button"
          onClick={onSave ? startEdit : onEdit}
          title="Editar presupuesto"
          aria-label={`Editar presupuesto de ${name}`}
          className="absolute right-3 top-1/2 flex min-h-11 -translate-y-1/2 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--color-primary-strong)] transition-colors hover:bg-[var(--color-primary)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
        >
          <SymbolicIcon name="pencil" size={12} />
          Editar
        </button>
      )}
    </div>
  );
}

// ─── Category Group Section ────────────────────────────────────

function CategoryGroupSection({
  displayName,
  color,
  groupName,
  allCategories,
  onAddBudget,
  onCategoryClick,
  onCategoryEdit,
  onCategorySave,
  onEditGroup,
}: {
  name: string;
  displayName: string;
  color: string;
  groupName: string;
  allCategories: BudgetSummaryItem[];
  onAddBudget: () => void;
  onCategoryClick: (cat: BudgetSummaryItem) => void;
  onCategoryEdit: (cat: BudgetSummaryItem) => void;
  onCategorySave: (categoryId: number, amount: number) => Promise<void>;
  onEditGroup: () => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const currency = allCategories[0]?.currency ?? "ARS";

  // Collect ALL subcategories from ALL parent categories, then filter by this group's budget_group
  const allSubcategories = allCategories.flatMap((cat) => cat.children);
  const groupSubcategories = allSubcategories.filter((c) => c.budget_group === groupName);
  // Show all subcategories that have a budget OR have ever had expenses
  const visibleSubcategories = groupSubcategories.filter((c) => c.has_budget || c.spent_amount > 0);

  // Calculate totals from subcategories in this group
  const totalBudget = groupSubcategories.reduce((s, c) => s + c.budget_amount, 0);
  const totalSpent = groupSubcategories.reduce((s, c) => s + c.spent_amount, 0);
  const totalRemaining = totalBudget - totalSpent;

  if (visibleSubcategories.length === 0) return null;

  return (
    <div className="rounded-xl border border-[var(--border-color)] overflow-hidden bg-[var(--color-surface)]">
      {/* Group Header */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setExpanded(!expanded)}
          aria-expanded={expanded}
          className="flex w-full flex-col gap-2 px-5 py-4 pr-24 text-left transition-colors hover:bg-[var(--color-base-alt)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <div
              className="h-3.5 w-3.5 flex-shrink-0 rounded-full"
              style={{ backgroundColor: color }}
            />
            <h3 className="min-w-0 truncate text-[15px] font-semibold text-primary">
              {displayName}
            </h3>
            <span className="flex-shrink-0 whitespace-nowrap rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs text-[var(--text-tertiary)]">
              {visibleSubcategories.length}{" "}
              {visibleSubcategories.length === 1 ? "subcategoría" : "subcategorías"}
            </span>
          </div>
          <div className="flex flex-shrink-0 items-center justify-between gap-4 sm:justify-end">
            {totalBudget > 0 && (
              <span
                className={`shrink-0 whitespace-nowrap text-xs font-semibold sm:text-sm ${
                  totalRemaining < 0
                    ? "text-[var(--color-danger-text)]"
                    : "text-[var(--color-success-text)]"
                }`}
              >
                {totalRemaining >= 0
                  ? `${formatMoney(totalRemaining, currency)} rest.`
                  : `-${formatMoney(Math.abs(totalRemaining), currency)}`}
              </span>
            )}
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden="true"
              className={`text-[var(--text-tertiary)] transition-transform ${
                expanded ? "rotate-180" : ""
              }`}
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </div>
        </button>
        <button
          type="button"
          title={`Editar grupo ${displayName}`}
          aria-label={`Editar grupo ${displayName}`}
          onClick={onEditGroup}
          className="absolute right-12 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg text-[var(--text-tertiary)] hover:text-[var(--color-primary-strong)] hover:bg-[var(--color-primary)]/10 transition flex items-center justify-center"
        >
          <SymbolicIcon name="pencil" size={13} />
        </button>
      </div>

      {/* Subcategories List */}
      {expanded && (
        <div className="border-t border-[var(--border-color)] bg-[var(--color-base)]/50">
          {visibleSubcategories.map((cat) => (
            <CategoryBar
              key={cat.category_id}
              name={cat.category_name}
              color={cat.category_color}
              spent={cat.spent_amount}
              budget={cat.budget_amount}
              avgMonthly={cat.avg_monthly}
              monthsWithData={cat.months_with_data}
              currency={cat.currency ?? currency}
              onClick={() => onCategoryClick(cat)}
              onEdit={() => onCategoryEdit(cat)}
              onSave={
                cat.category_id !== null
                  ? (amount) => onCategorySave(cat.category_id as number, amount)
                  : undefined
              }
            />
          ))}
          <div className="px-5 py-3 border-t border-[var(--border-color)]">
            <button
              onClick={onAddBudget}
              className="text-xs text-[var(--color-primary-strong)] hover:underline font-medium"
            >
              + Agregar presupuesto
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Event Card ────────────────────────────────────────────────

function EventCard({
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
        : pct >= 60
          ? "var(--gnome-yellow-4)"
          : "var(--color-success)";

  return (
    <div className="card p-4 relative">
      <button
        type="button"
        onClick={() => onClick(event)}
        className="w-full text-left pr-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
      >
        {/* Header */}
        <div className="mb-2">
          <h4 className="text-[15px] font-semibold text-primary">{event.name}</h4>
          <p className="text-xs text-[var(--text-tertiary)]">
            {event.start_date} — {event.end_date}
          </p>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-3 gap-3 mb-3">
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

        {/* Progress bar */}
        <div className="h-2 bg-[var(--color-base-alt)] rounded-full overflow-hidden mb-2">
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
        className="absolute right-3 top-3 text-[var(--text-tertiary)] hover:text-[var(--color-error)] text-lg p-1 rounded"
      >
        <span aria-hidden="true">×</span>
      </button>

      {/* Actions */}
      <div className="flex gap-2 mt-3">
        <button
          type="button"
          onClick={() => onLinkExpenses(event)}
          className="flex-1 px-3 py-2 text-xs font-medium text-[var(--color-primary-strong)] border border-[var(--color-primary)]/30 rounded-lg hover:bg-[var(--color-primary)]/10 transition-colors"
        >
          Vincular gastos
        </button>
      </div>
    </div>
  );
}

// ─── Unassigned Section (inline suggestions, replaces banner) ─────

function UnbudgetedSection() {
  const qc = useQueryClient();

  const { data: suggestionsData } = useQuery({
    queryKey: ["budget-suggestions"],
    queryFn: getBudgetSuggestions,
  });

  const applyMutation = useMutation({
    mutationFn: async (s: BudgetSuggestion) => {
      const { createBudget } = await import("../api/client");
      return createBudget({ category_id: s.category_id, amount: s.suggested });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budgets"] });
      qc.invalidateQueries({ queryKey: ["budget-summary"] });
      qc.invalidateQueries({ queryKey: ["budget-suggestions"] });
    },
  });

  const items = (suggestionsData?.suggestions ?? []).filter((s) => !s.has_budget);
  if (items.length === 0) return null;

  return (
    <div className="mb-6">
      <p className="adw-caption-heading text-[var(--text-tertiary)] px-1 mb-1.5">
        SIN ASIGNAR · {items.length} {items.length === 1 ? "CATEGORÍA" : "CATEGORÍAS"}
      </p>
      <div className="rounded-xl border border-[var(--border-color)] overflow-hidden bg-[var(--color-surface)]">
        {items.map((s) => {
          const icon = getCategoryIcon(s.category_name);
          return (
            <div
              key={s.category_id}
              className="py-3 px-4 border-b border-[var(--border-color)] last:border-b-0"
            >
              <div className="flex items-center justify-between mb-0.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center"
                    style={{ backgroundColor: `${s.category_color}20` }}
                  >
                    {icon ? (
                      <SymbolicIcon name={icon} size={14} />
                    ) : (
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: s.category_color }}
                      />
                    )}
                  </span>
                  <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                    {s.category_name}
                  </span>
                </div>
                <div className="flex items-center gap-2 flex-shrink-0">
                  {s.months_with_data < 3 && (
                    <span className="text-xs font-medium px-2 py-0.5 rounded-full text-[var(--text-tertiary)] bg-[var(--color-base-alt)]">
                      evidencia limitada
                    </span>
                  )}
                  <span className="text-xs text-[var(--text-tertiary)] italic">
                    sin presupuesto
                  </span>
                </div>
              </div>
              <p className="text-sm text-[var(--text-secondary)] mb-2 ml-9">
                prom {formatMoney(s.avg_monthly, s.currency ?? "ARS")}/mes
                {s.months_with_data < 3 && " · poco historial"}
              </p>
              <div
                className="flex items-center justify-between gap-2 ml-9 rounded-lg px-3 py-2"
                style={{
                  backgroundColor: "color-mix(in srgb, var(--color-primary) 6%, transparent)",
                  border: "1px dashed color-mix(in srgb, var(--color-primary) 40%, transparent)",
                }}
              >
                <span className="text-sm text-[var(--text-secondary)]">
                  Sugerido <strong>{formatMoney(s.suggested, s.currency ?? "ARS")}</strong>
                </span>
                <button
                  onClick={() => applyMutation.mutate(s)}
                  disabled={applyMutation.isPending}
                  className="text-xs text-[var(--color-primary-strong)] hover:underline font-medium disabled:opacity-50"
                >
                  Asignar
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Edit Budget Modal (single category: create / update / delete) ─

function EditBudgetModal({
  category,
  onClose,
}: {
  category: BudgetSummaryItem;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: budgets = [] } = useQuery({
    queryKey: ["budgets"],
    queryFn: () => import("../api/client").then((m) => m.getBudgets()),
  });
  const currency = category.currency ?? "ARS";
  const existing = budgets.find((b) => b.category_id === category.category_id) ?? null;
  const fallback =
    existing?.amount ?? (category.avg_monthly > 0 ? Math.round(category.avg_monthly) : null);
  const [amount, setAmount] = useState<number | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  const [levelsText, setLevelsText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const value = amount ?? fallback;
  const levelsFallback =
    existing?.alert_thresholds?.map((l) => Math.round(l * 100)).join(", ") ?? "75, 90, 100";
  const levelsValue = levelsText ?? levelsFallback;
  const groupValue = group ?? category.budget_group ?? "necesidades";
  const icon = getCategoryIcon(category.category_name);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["budgets"] });
    qc.invalidateQueries({ queryKey: ["budget-summary"] });
    qc.invalidateQueries({ queryKey: ["budget-suggestions"] });
    qc.invalidateQueries({ queryKey: ["budget-groups"] });
    qc.invalidateQueries({ queryKey: ["categories"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const { createBudget, updateBudget, updateCategoryGroup } = await import("../api/client");
      if (!value || value <= 0) throw new Error("Ingresá un monto mayor a cero");
      const levels = levelsValue
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isFinite(n));
      if (levels.length < 1 || levels.length > 5 || levels.some((n) => n <= 0 || n > 200)) {
        throw new Error("Niveles inválidos: ej. 75, 90, 100 (1-5 valores entre 1 y 200)");
      }
      const alert_thresholds = [...new Set(levels)].sort((a, b) => a - b).map((n) => n / 100);
      if (group && group !== category.budget_group && category.category_id !== null) {
        await updateCategoryGroup(category.category_id, group);
      }
      if (existing) return updateBudget(existing.id, { amount: value, alert_thresholds });
      return createBudget({ category_id: category.category_id!, amount: value, alert_thresholds });
    },
    onSuccess: () => {
      invalidate();
      onClose();
    },
    onError: (e: unknown) => setError(e instanceof Error ? e.message : "No se pudo guardar"),
  });

  const deleteMutation = useMutation({
    mutationFn: async () => {
      const { deleteBudget } = await import("../api/client");
      if (!existing) throw new Error("Sin presupuesto para eliminar");
      return deleteBudget(existing.id);
    },
    onSuccess: () => {
      invalidate();
      onClose();
    },
    onError: () => setError("No se pudo eliminar"),
  });

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title={category.category_name}
      description={
        existing
          ? `Actual: ${formatMoney(existing.amount, currency)}${
              category.avg_monthly > 0
                ? ` · prom ${formatMoney(category.avg_monthly, currency)}/mes`
                : ""
            }`
          : "Sin presupuesto asignado"
      }
      size="md"
      footer={
        <div className="flex gap-2">
          {existing && (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              disabled={deleteMutation.isPending || saveMutation.isPending}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[var(--color-danger-text)] border border-[var(--color-danger)]/30 hover:bg-[var(--color-danger)]/10 disabled:opacity-50"
            >
              {deleteMutation.isPending ? "Eliminando..." : "Eliminar"}
            </button>
          )}
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
            className="px-4 py-2 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {saveMutation.isPending ? "Guardando..." : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-3">
          <span
            className="w-8 h-8 rounded-full flex-shrink-0 flex items-center justify-center"
            style={{ backgroundColor: `${category.category_color}20` }}
          >
            {icon ? (
              <SymbolicIcon name={icon} size={16} />
            ) : (
              <span
                className="w-2.5 h-2.5 rounded-full"
                style={{ backgroundColor: category.category_color }}
              />
            )}
          </span>
          <p className="text-xs text-[var(--text-tertiary)]">
            El límite es mensual y se reinicia cada mes.
          </p>
        </div>
        <Field label="Límite mensual" required error={error ?? undefined}>
          <CurrencyInput
            id="budget-limit"
            value={value}
            onChange={(v) => setAmount(v)}
            placeholder="0,00"
          />
        </Field>
        {category.avg_monthly > 0 && (
          <button
            type="button"
            onClick={() => setAmount(Math.round(category.avg_monthly))}
            className="text-sm text-[var(--color-primary-strong)] hover:underline font-medium"
          >
            Usar prom {formatMoney(category.avg_monthly, currency)}
          </button>
        )}
        <Field
          label="Niveles de alerta (% del límite)"
          help="Recibís un aviso cada vez que el gasto cruza uno de estos niveles"
        >
          <input
            id="budget-levels"
            type="text"
            value={levelsValue}
            onChange={(e) => setLevelsText(e.target.value)}
            placeholder="75, 90, 100"
            className="w-full px-3 py-2 rounded-md border border-[var(--border-color)] text-sm text-[var(--text-primary)] bg-[var(--color-base-container)] focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary transition"
          />
        </Field>
        <Field label="Grupo">
          <Select
            id="budget-group"
            value={groupValue}
            onChange={(v) => setGroup(v)}
            options={[
              { value: "necesidades", label: "Necesidades" },
              { value: "gustos", label: "Gustos" },
              { value: "ahorro", label: "Ahorro" },
            ]}
          />
        </Field>
      </div>
      <ConfirmDialog
        isOpen={confirmDelete}
        title="Eliminar presupuesto"
        message={`¿Eliminar el límite de ${category.category_name}? Los gastos se conservan.`}
        confirmLabel="Eliminar"
        onConfirm={() => {
          setConfirmDelete(false);
          deleteMutation.mutate();
        }}
        onCancel={() => setConfirmDelete(false)}
      />
    </Dialog>
  );
}

// ─── Help Panel (right slide-over, toggled by ?) ────────────────

function BudgetHelpPanel({ groups, onClose }: { groups: BudgetGroup[]; onClose: () => void }) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { data: suggestionsData } = useQuery({
    queryKey: ["budget-suggestions"],
    queryFn: getBudgetSuggestions,
  });
  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => import("../api/client").then((m) => m.getCategories()),
  });

  const trapRef = useFocusTrap(true, onClose);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["budgets"] });
    qc.invalidateQueries({ queryKey: ["budget-summary"] });
    qc.invalidateQueries({ queryKey: ["budget-suggestions"] });
    qc.invalidateQueries({ queryKey: ["budget-groups"] });
  };

  const pending = (suggestionsData?.suggestions ?? []).filter(
    (s) => !s.has_budget && s.suggested > 0,
  );
  const groupOf = (categoryId: number) =>
    allCategories.find((c) => c.id === categoryId)?.budget_group ?? "necesidades";

  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const createMany = useMutation({
    mutationFn: async (items: BudgetSuggestion[]) => {
      const { createBudget } = await import("../api/client");
      const results = await Promise.allSettled(
        items.map((s) => createBudget({ category_id: s.category_id, amount: s.suggested })),
      );
      const done = results.filter((r) => r.status === "fulfilled").length;
      if (done === 0) throw new Error("No se pudo crear ningún presupuesto");
      return done;
    },
    onSuccess: (done) => {
      invalidate();
      setFeedback({ ok: true, text: `Se crearon ${done} presupuesto${done === 1 ? "" : "s"}.` });
    },
    onError: () => {
      setFeedback({ ok: false, text: "Algo falló al crear. Probá de nuevo." });
    },
  });

  const block = "text-xs text-[var(--text-secondary)] mt-1 leading-relaxed";
  const example =
    "mt-1.5 rounded-lg px-2.5 py-2 text-xs text-[var(--text-secondary)] bg-[var(--color-base)] border border-[var(--border-color)]";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-help-title"
        className="relative w-full max-w-md bg-[var(--color-surface)] border-l border-[var(--border-color)] shadow-xl overflow-y-auto animate-slide-in"
      >
        <div className="sticky top-0 z-10 bg-[var(--color-surface)] border-b border-[var(--border-color)] px-5 py-4">
          <div className="flex items-center justify-between">
            <h2 id="budget-help-title" className="text-base font-semibold text-primary">
              Ayuda de presupuestos
            </h2>
            <button
              onClick={onClose}
              aria-label="Cerrar ayuda"
              className="w-8 h-8 rounded-lg hover:bg-[var(--color-base-alt)] flex items-center justify-center transition-colors text-lg text-[var(--text-tertiary)]"
            >
              ×
            </button>
          </div>
          <p className="adw-caption text-[var(--text-tertiary)] mt-0.5">
            Lo esencial con ejemplos. El detalle vive en la Guía completa.
          </p>
        </div>

        <div className="px-5 py-4 space-y-5">
          <section>
            <p className="text-sm font-semibold text-primary">¿Qué es un presupuesto?</p>
            <p className={block}>
              Un límite mensual por categoría. Si te acercás, la fila te avisa antes de que se
              descontrole.
            </p>
            <p className={example}>
              Ej: Supermercado $120.000 → a los $96.000 (80%) ves <strong>Cuidado</strong>.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">¿Para qué sirven?</p>
            <p className={block}>
              Para saber a mitad de mes si vas a llegar, decidir dónde recortar y separar ahorro con
              meta.
            </p>
            <p className={example}>
              Con presupuesto tenés: avisos al 80/100% · ritmo diario · reportes contra tu límite.
              Sin presupuesto, solo ves gastos y promedios.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Necesidades · Gustos · Ahorro</p>
            <p className={block}>
              Reparto orientativo 50/30/20 de tus ingresos, no una regla exacta.
            </p>
            <p className={example}>
              Ej con $500.000: Necesidades ~$250.000 (super, transporte, salud) · Gustos ~$150.000
              (salidas, delivery) · Ahorro ~$100.000.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Armá el tuyo en 3 pasos</p>
            <p className={block}>
              1. Asigná desde Sin asignar con un click (usa tu promedio). 2. Ajustá montos con el
              lápiz de cada fila. 3. Mirá el ritmo diario.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Generar desde promedios</p>
            <p className={block}>
              Creá todo lo sugerido de una vez, o completá por grupo. Con poco historial verás{" "}
              <em>evidencia limitada</em>: úsalo como punto de partida y ajustá el mes que viene.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              <button
                onClick={() => {
                  setFeedback(null);
                  createMany.mutate(pending);
                }}
                disabled={pending.length === 0 || createMany.isPending}
                className="px-3 py-1.5 text-xs font-medium text-[var(--color-primary-strong)] border border-[var(--color-primary)]/30 rounded-lg hover:bg-[var(--color-primary)]/10 transition-colors disabled:opacity-50"
              >
                {createMany.isPending ? "Creando..." : `Crear desde promedios (${pending.length})`}
              </button>
              {groups.map((g) => {
                const items = pending.filter((s) => groupOf(s.category_id) === g.name);
                if (items.length === 0) return null;
                const first = items[0];
                return (
                  <div key={g.name}>
                    <button
                      onClick={() => {
                        setFeedback(null);
                        createMany.mutate(items);
                      }}
                      disabled={createMany.isPending}
                      title={`Ej: ${first.category_name} ${formatMoney(first.suggested, first.currency ?? "ARS")}`}
                      className="px-3 py-1.5 text-xs font-medium text-[var(--color-primary-strong)] border border-[var(--color-primary)]/30 rounded-lg hover:bg-[var(--color-primary)]/10 transition-colors disabled:opacity-50"
                    >
                      Completar {g.display_name} ({items.length})
                    </button>
                    <p className="text-sm text-[var(--text-tertiary)] mt-1">
                      Ej: {first.category_name}{" "}
                      {formatMoney(first.suggested, first.currency ?? "ARS")}
                    </p>
                  </div>
                );
              })}
            </div>
            {pending.slice(0, 3).length > 0 && (
              <div
                aria-hidden="true"
                className="mt-2 rounded-lg px-2.5 py-2 border border-dashed border-[var(--color-primary)]/40 bg-[var(--color-primary)]/5"
              >
                <p className="text-xs font-semibold text-[var(--text-tertiary)] mb-1">
                  Se crearían así:
                </p>
                {pending.slice(0, 3).map((s) => (
                  <div
                    key={s.category_id}
                    className="flex items-center justify-between text-sm py-0.5"
                  >
                    <span className="inline-flex items-center gap-2 text-[var(--text-primary)]">
                      <span
                        className="w-3 h-3 rounded-full inline-block"
                        style={{ backgroundColor: s.category_color }}
                      />
                      {s.category_name}
                    </span>
                    <strong>{formatMoney(s.suggested, s.currency ?? "ARS")}</strong>
                  </div>
                ))}
                {pending.length > 3 && (
                  <p className="text-xs text-[var(--text-tertiary)] mt-1">
                    +{pending.length - 3} más
                  </p>
                )}
              </div>
            )}
            {feedback && (
              <p
                className={`text-xs font-medium mt-2 ${
                  feedback.ok
                    ? "text-[var(--color-success-text)]"
                    : "text-[var(--color-danger-text)]"
                }`}
              >
                {feedback.text}
              </p>
            )}
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Cómo leer cada fila</p>
            <p className={block}>
              Restante en verde = vas bien; Excedido en rojo = pasaste el límite. La barra y el %
              son contra tu presupuesto; el "prom" es tu media de 3 meses.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Promedio diario y eventos</p>
            <p className={block}>
              El ritmo compara tu gasto por día contra el ideal según tu presupuesto. Dentro de
              banda = vas a cerrar bien el mes. Los eventos (vacaciones, mudanza) son presupuestos
              con fecha.
            </p>
          </section>

          <button
            onClick={() => {
              onClose();
              navigate("/guide/budgeting");
            }}
            className="text-xs text-[var(--color-primary-strong)] hover:underline font-medium"
          >
            Guía completa de presupuestos →
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Quick Config Modal ────────────────────────────────────────

// ─── Overview Modal: everything budgeted + unassigned with spending ─

function QuickConfigModal({
  onClose,
  onEditCategory,
}: {
  onClose: () => void;
  onEditCategory: (cat: BudgetSummaryItem) => void;
}) {
  const { data: allCategories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: () => import("../api/client").then((m) => m.getCategories()),
  });
  const { data: budgets = [] } = useQuery({
    queryKey: ["budgets"],
    queryFn: () => import("../api/client").then((m) => m.getBudgets()),
  });
  const { data: summary } = useQuery({
    queryKey: ["budget-summary"],
    queryFn: () => import("../api/client").then((m) => m.getBudgetSummary()),
  });
  const currency = summary?.currency ?? "ARS";
  const [searchQuery, setSearchQuery] = useState("");

  const catById = new Map(allCategories.map((c) => [c.id, c]));
  const parentNameOf = (cat: (typeof allCategories)[number]) =>
    cat.parent_id ? (catById.get(cat.parent_id)?.name ?? null) : null;

  // Context per category from summary (spent MTD + avg + evidence + status)
  const summaryMap = new Map<
    number,
    { spent: number; avg: number; months: number; budget: number; status: string }
  >();
  for (const p of summary?.categories ?? []) {
    for (const ch of [p, ...p.children]) {
      if (ch.category_id !== null && !summaryMap.has(ch.category_id)) {
        summaryMap.set(ch.category_id, {
          spent: ch.spent_amount,
          avg: ch.avg_monthly,
          months: ch.months_with_data,
          budget: ch.budget_amount,
          status: ch.status,
        });
      }
    }
  }

  type Row = {
    key: number;
    name: string;
    parent: string | null;
    color: string;
    budget: number;
    spent: number;
    avg: number;
    months: number;
    status: string;
    group: string;
    hasBudget: boolean;
  };

  const budgetedRows: Row[] = [];
  for (const b of budgets) {
    const cat = catById.get(b.category_id);
    const ctx = summaryMap.get(b.category_id);
    budgetedRows.push({
      key: b.category_id,
      name: cat?.name ?? "Categoría eliminada",
      parent: cat ? parentNameOf(cat) : null,
      color: cat?.color ?? "#71717a",
      budget: b.amount,
      spent: ctx?.spent ?? 0,
      avg: ctx?.avg ?? 0,
      months: ctx?.months ?? 0,
      status: ctx?.status ?? (b.amount > 0 ? "ok" : "no_budget"),
      group: cat?.budget_group ?? "necesidades",
      hasBudget: true,
    });
  }

  const budgetedIds = new Set(budgets.map((b) => b.category_id));
  const unassignedRows: Row[] = [];
  for (const cat of allCategories) {
    const isLeaf = !allCategories.some((p) => p.parent_id === cat.id);
    if (!isLeaf || budgetedIds.has(cat.id)) continue;
    const ctx = summaryMap.get(cat.id);
    if (!ctx || (ctx.spent <= 0 && ctx.avg <= 0)) continue;
    unassignedRows.push({
      key: cat.id,
      name: cat.name,
      parent: parentNameOf(cat),
      color: cat.color,
      budget: 0,
      spent: ctx.spent,
      avg: ctx.avg,
      months: ctx.months,
      status: "no_budget",
      group: cat.budget_group || "necesidades",
      hasBudget: false,
    });
  }

  const q = searchQuery.trim().toLowerCase();
  const match = (r: Row) =>
    !q || r.name.toLowerCase().includes(q) || (r.parent ?? "").toLowerCase().includes(q);
  const budgeted = budgetedRows.filter(match).sort((a, b) => b.budget - a.budget);
  const unassigned = unassignedRows.filter(match).sort((a, b) => b.avg - a.avg);
  const totalAssigned = budgetedRows.reduce((s, r) => s + r.budget, 0);

  const toEditItem = (r: Row): BudgetSummaryItem => ({
    category_id: r.key,
    category_name: r.name,
    category_color: r.color,
    budget_group: r.group,
    budget_amount: r.budget,
    spent_amount: r.spent,
    avg_monthly: r.avg,
    months_with_data: r.months,
    percentage: 0,
    status: r.status as BudgetSummaryItem["status"],
    has_budget: r.hasBudget,
    children: [],
  });

  const statusColor = (s: string) =>
    s === "exceeded"
      ? "var(--color-danger)"
      : s === "warning"
        ? "var(--color-warning)"
        : s === "ok"
          ? "var(--color-success)"
          : "var(--text-tertiary)";

  const renderRow = (r: Row) => {
    const icon = getCategoryIcon(r.name);
    const remaining = r.budget - r.spent;
    return (
      <div
        key={r.key}
        className="py-2.5 px-3 rounded-lg hover:bg-[var(--color-base-alt)] transition-colors"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="w-7 h-7 rounded-full flex-shrink-0 flex items-center justify-center"
              style={{ backgroundColor: `${r.color}20` }}
            >
              {icon ? (
                <SymbolicIcon name={icon} size={14} />
              ) : (
                <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: r.color }} />
              )}
            </span>
            <div className="min-w-0">
              <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                {r.parent ? `${r.parent} > ${r.name}` : r.name}
              </p>
              <p className="text-sm text-[var(--text-tertiary)]">
                {r.hasBudget ? (
                  <>
                    {formatMoney(r.budget, currency)} presup. · gastado{" "}
                    {formatMoney(r.spent, currency)}
                    {r.avg > 0 && <> · prom {formatMoney(r.avg, currency)}</>}
                    {r.months < 3 && " · poco historial"}
                  </>
                ) : (
                  <>
                    gastado {formatMoney(r.spent, currency)}
                    {r.avg > 0 && <> · prom {formatMoney(r.avg, currency)}</>}
                    {r.months < 3 && " · poco historial"}
                  </>
                )}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {r.hasBudget && (
              <span
                className="text-sm font-semibold"
                style={{
                  color: remaining < 0 ? "var(--color-danger)" : "var(--color-success)",
                }}
              >
                {remaining >= 0
                  ? `${formatMoney(remaining, currency)} rest.`
                  : `-${formatMoney(Math.abs(remaining), currency)}`}
              </span>
            )}
            <span
              className="inline-flex items-center"
              title={budgetStatusFromBackend(r.status).label}
              style={{ color: statusColor(r.status) }}
            >
              <SymbolicIcon name={budgetStatusFromBackend(r.status).icon} size={12} />
              <span className="sr-only">{budgetStatusFromBackend(r.status).label}</span>
            </span>
            <button
              onClick={() => onEditCategory(toEditItem(r))}
              title={r.hasBudget ? `Editar ${r.name}` : `Asignar presupuesto a ${r.name}`}
              aria-label={r.hasBudget ? `Editar ${r.name}` : `Asignar presupuesto a ${r.name}`}
              className="inline-flex min-h-11 items-center rounded-lg px-2 text-xs font-medium text-[var(--color-primary-strong)] transition-colors hover:bg-[var(--color-primary)]/10"
            >
              {r.hasBudget ? "Editar" : "Asignar"}
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Todo lo presupuestado"
      description={`${budgeted.length} con presupuesto · ${unassigned.length} con gasto sin asignar · total ${formatMoney(totalAssigned, currency)}`}
      closeLabel="Cerrar diálogo"
      size="xl"
      footer={
        <div className="flex gap-2">
          <div className="flex-1" />
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]"
          >
            Cerrar
          </button>
        </div>
      }
    >
      <div className="mb-4">
        <Field label="Buscar categoría" id="quick-config-search">
          <input
            id="quick-config-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar categoría..."
            className="input w-full text-sm"
          />
        </Field>
      </div>
      {budgeted.length === 0 && unassigned.length === 0 ? (
        <EmptyState
          icon="cash"
          title="Sin presupuestos ni gastos"
          description="Creá tu primer presupuesto desde una categoría con gasto o desde cero."
          action={{ label: "Cerrar", onClick: onClose }}
        />
      ) : (
        <>
          {budgeted.length > 0 && (
            <div className="mb-5">
              <p className="adw-caption-heading text-[var(--text-tertiary)] px-1 mb-1.5">
                PRESUPUESTADAS
              </p>
              <div className="rounded-xl border border-[var(--border-color)] overflow-hidden">
                {budgeted.map(renderRow)}
              </div>
            </div>
          )}
          {unassigned.length > 0 && (
            <div>
              <p className="adw-caption-heading text-[var(--text-tertiary)] px-1 mb-1.5">
                SIN ASIGNAR
              </p>
              <div className="rounded-xl border border-[var(--border-color)] overflow-hidden">
                {unassigned.map(renderRow)}
              </div>
            </div>
          )}
        </>
      )}
    </Dialog>
  );
}
// ─── Edit Group Modal ──────────────────────────────────────────

function EditGroupModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const { data: allGroups = [] } = useQuery({
    queryKey: ["budget-groups"],
    queryFn: getBudgetGroups,
  });
  const currency = allGroups[0]?.currency ?? "ARS";

  // Amounts are the source of truth; percentages derive from the total
  // assigned. `edited` only holds user-typed values so async loads can't
  // go stale.
  const [edited, setEdited] = useState<Record<string, number>>({});

  const amountOf = (name: string) => {
    if (edited[name] !== undefined) return edited[name];
    return allGroups.find((g) => g.name === name)?.amount ?? 0;
  };
  const total = allGroups.reduce((s, g) => s + amountOf(g.name), 0);
  const pctOf = (name: string) => (total > 0 ? (amountOf(name) / total) * 100 : 0);

  const updateMutation = useMutation({
    mutationFn: async () => {
      const { updateBudgetGroup } = await import("../api/client");
      const promises = [];
      for (const g of allGroups) {
        promises.push(
          updateBudgetGroup(g.id, {
            percentage: Math.round(pctOf(g.name) * 10) / 10,
            amount: amountOf(g.name),
          }),
        );
      }
      return Promise.all(promises);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budget-groups"] });
      qc.invalidateQueries({ queryKey: ["budget-summary"] });
      onClose();
    },
  });

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Editar grupos"
      description="Definí los montos. Como guía, la relación entre grupos conviene que ronde el 50/30/20 de tus ingresos (no hace falta que sea exacta)."
      size="md"
      footer={
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => updateMutation.mutate()}
            disabled={updateMutation.isPending}
            className="flex-1 px-4 py-2 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {updateMutation.isPending ? "Guardando..." : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {allGroups.map((g) => (
          <div key={g.name} className="p-3 rounded-lg border border-[var(--border-color)]">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-primary">{g.display_name}</p>
              <span className="text-xs text-[var(--text-tertiary)]">
                ~= {pctOf(g.name).toFixed(1)}%
              </span>
            </div>
            <Field label="Monto mensual" id={`group-amount-${g.name}`}>
              <input
                id={`group-amount-${g.name}`}
                type="number"
                value={edited[g.name] ?? g.amount ?? ""}
                onChange={(e) =>
                  setEdited({ ...edited, [g.name]: parseFloat(e.target.value) || 0 })
                }
                placeholder="0"
                className="input w-full text-xs"
              />
            </Field>
          </div>
        ))}
        <p className="text-sm text-[var(--text-secondary)] text-center">
          Total asignado: <strong>{formatMoney(total, currency)}</strong>
        </p>
      </div>
    </Dialog>
  );
}

// ─── New Event Modal ───────────────────────────────────────────

function NewEventModal({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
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
      qc.invalidateQueries({ queryKey: ["budget-events"] });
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
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => createMutation.mutate()}
            disabled={!name || !startDate || !endDate || !totalAmount || createMutation.isPending}
            className="flex-1 px-4 py-2 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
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
            onChange={(e) => setName(e.target.value)}
            placeholder="Ej: Vacaciones"
            className="input w-full"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Inicio" required>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="input w-full"
            />
          </Field>
          <Field label="Fin" required>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="input w-full"
            />
          </Field>
        </div>
        <Field label="Presupuesto total" required>
          <input
            type="number"
            value={totalAmount}
            onChange={(e) => setTotalAmount(e.target.value)}
            className="input w-full"
          />
        </Field>
      </div>
    </Dialog>
  );
}

// ─── Category Side Panel ──────────────────────────────────────

function CategorySidePanel({
  category,
  onClose,
  month,
}: {
  category: BudgetSummaryItem;
  onClose: () => void;
  month: string;
}) {
  const currency = category.currency ?? "ARS";

  // Collect category IDs: the category itself + its children
  const categoryIds = [category.category_id, ...category.children.map((c) => c.category_id)].filter(
    (id): id is number => id !== null,
  );

  const [expenses, setExpenses] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (categoryIds.length === 0) {
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    import("../api/client").then((m) =>
      m
        .getExpenses({
          category_ids: categoryIds.join(","),
          month,
        })
        .then((data) => {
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
        }),
    );

    return () => {
      cancelled = true;
    };
  }, [categoryIds.join(","), month]);

  const trapRef = useFocusTrap(true, onClose);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" />

      {/* Panel */}
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-category-title"
        className="relative w-full max-w-md bg-[var(--color-surface)] border-l border-[var(--border-color)] shadow-xl overflow-y-auto animate-slide-in"
      >
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[var(--color-surface)] border-b border-[var(--border-color)] px-5 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div
                className="w-4 h-4 rounded-full"
                style={{ backgroundColor: category.category_color }}
              />
              <div>
                <h2 id="budget-category-title" className="text-base font-semibold text-primary">
                  {category.category_name}
                </h2>
                <p className="text-sm text-[var(--text-secondary)]">
                  {formatMoney(category.budget_amount - category.spent_amount, currency)} restantes
                  de {formatMoney(category.budget_amount, currency)}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de categoría"
              className="w-8 h-8 rounded-lg hover:bg-[var(--color-base-alt)] flex items-center justify-center transition-colors"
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
        </div>

        {/* Expenses List */}
        <div className="px-5 py-4">
          {isLoading ? (
            <div className="text-center py-8">
              <p className="text-sm text-[var(--text-tertiary)]">Cargando gastos...</p>
            </div>
          ) : expenses.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm text-[var(--text-tertiary)]">
                No hay gastos en esta categoría este mes
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {expenses.map((expense: any) => (
                <div
                  key={expense.id}
                  className="flex items-center justify-between py-2 border-b border-[var(--border-color)]"
                >
                  <div>
                    <p className="text-sm text-[var(--text-primary)]">{expense.description}</p>
                    <p className="text-xs text-[var(--text-tertiary)]">{expense.date}</p>
                  </div>
                  <p className="text-sm font-semibold text-[var(--text-primary)]">
                    {formatMoney(expense.amount, expense.currency)}
                  </p>
                </div>
              ))}
              <div className="flex justify-between pt-2 font-semibold">
                <span className="text-sm text-[var(--text-secondary)]">Total</span>
                <span className="text-sm text-primary">{formatMoneyTotals(expenses)}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Event Side Panel ──────────────────────────────────────────

function EventSidePanel({
  event,
  currency = "ARS",
  onClose,
}: {
  event: BudgetEvent;
  currency?: string;
  onClose: () => void;
}) {
  const [expenses, setExpenses] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    import("../api/client").then((m) =>
      m.getEventExpenses(event.id).then((data) => {
        if (!cancelled) {
          setExpenses(data);
          setIsLoading(false);
        }
      }),
    );
    return () => {
      cancelled = true;
    };
  }, [event.id]);

  const trapRef = useFocusTrap(true, onClose);

  const linkedExpenses = expenses.filter((e: any) => e.linked);
  const availableExpenses = expenses.filter((e: any) => !e.linked);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-event-title"
        className="relative w-full max-w-md bg-[var(--color-surface)] border-l border-[var(--border-color)] shadow-xl overflow-y-auto animate-slide-in"
      >
        <div className="sticky top-0 z-10 bg-[var(--color-surface)] border-b border-[var(--border-color)] px-5 py-4">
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
              className="w-8 h-8 rounded-lg hover:bg-[var(--color-base-alt)] flex items-center justify-center"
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
          <div className="grid grid-cols-3 gap-3 mt-3">
            <div className="text-center">
              <p className="text-xs text-[var(--text-tertiary)] uppercase">Presupuesto</p>
              <p className="text-sm font-bold text-primary">
                {formatMoney(event.total_amount, currency)}
              </p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[var(--text-tertiary)] uppercase">Gastado</p>
              <p className="text-sm font-bold text-primary">{formatMoney(event.spent, currency)}</p>
            </div>
            <div className="text-center">
              <p className="text-xs text-[var(--text-tertiary)] uppercase">Restante</p>
              <p
                className={`text-sm font-bold ${
                  event.total_amount - event.spent < 0
                    ? "text-[var(--color-danger-text)]"
                    : "text-[var(--color-success-text)]"
                }`}
              >
                {formatMoney(event.total_amount - event.spent, currency)}
              </p>
            </div>
          </div>
        </div>

        <div className="px-5 py-4">
          {isLoading ? (
            <p className="text-sm text-[var(--text-tertiary)] text-center py-8">Cargando...</p>
          ) : (
            <>
              {linkedExpenses.length > 0 && (
                <div className="mb-4">
                  <p className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                    Vinculados ({linkedExpenses.length})
                  </p>
                  {linkedExpenses.map((exp: any) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between py-2 border-b border-[var(--border-color)]"
                    >
                      <div>
                        <p className="text-sm text-[var(--text-primary)]">{exp.description}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {exp.date} · {exp.category_name || "Sin categoría"}
                        </p>
                      </div>
                      <span className="text-sm font-semibold text-primary">
                        {formatMoney(exp.amount, exp.currency)}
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
                  <p className="text-xs font-semibold text-[var(--text-secondary)] mb-2">
                    Disponibles ({availableExpenses.length})
                  </p>
                  {availableExpenses.map((exp: any) => (
                    <div
                      key={exp.id}
                      className="flex items-center justify-between py-2 border-b border-[var(--border-color)] opacity-60"
                    >
                      <div>
                        <p className="text-sm text-[var(--text-primary)]">{exp.description}</p>
                        <p className="text-xs text-[var(--text-tertiary)]">
                          {exp.date} · {exp.category_name || "Sin categoría"}
                        </p>
                      </div>
                      <span className="text-sm text-[var(--text-secondary)]">
                        {formatMoney(exp.amount, exp.currency)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              {expenses.length === 0 && (
                <p className="text-sm text-[var(--text-tertiary)] text-center py-8">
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

// ─── Link Expenses to Event Modal ──────────────────────────────

function LinkExpensesModal({ event, onClose }: { event: BudgetEvent; onClose: () => void }) {
  const qc = useQueryClient();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());

  const { data: expenses = [], isLoading } = useQuery({
    queryKey: ["event-expenses", event.id],
    queryFn: () => import("../api/client").then((m) => m.getEventExpenses(event.id)),
  });

  const linkMutation = useMutation({
    mutationFn: () =>
      import("../api/client").then((m) => m.linkExpensesToEvent(event.id, Array.from(selectedIds))),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budget-events"] });
      onClose();
    },
  });

  const toggle = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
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
          <button
            type="button"
            onClick={onClose}
            className="flex-1 px-4 py-2 border border-[var(--border-color)] rounded-lg text-sm text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)]"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => linkMutation.mutate()}
            disabled={selectedIds.size === 0 || linkMutation.isPending}
            className="flex-1 px-4 py-2 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
          >
            {linkMutation.isPending ? "Vinculando..." : `Vincular (${selectedIds.size})`}
          </button>
        </div>
      }
    >
      {isLoading ? (
        <p className="text-sm text-[var(--text-tertiary)] text-center py-8">Cargando...</p>
      ) : expenses.length === 0 ? (
        <p className="text-sm text-[var(--text-tertiary)] text-center py-8">
          No hay gastos en este período
        </p>
      ) : (
        <div className="space-y-2 max-h-60 overflow-y-auto">
          {expenses.map((expense: any) => (
            <label
              key={expense.id}
              className="flex items-center gap-3 py-2 px-3 rounded-lg border border-[var(--border-color)] hover:bg-[var(--color-base-alt)] cursor-pointer transition-colors"
            >
              <input
                type="checkbox"
                checked={selectedIds.has(expense.id)}
                onChange={() => toggle(expense.id)}
                className="w-4 h-4 rounded accent-[var(--color-primary)]"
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
        <p className="text-sm text-[var(--text-secondary)] mt-3 text-center">
          Seleccionados: {formatMoneyTotals(expenses.filter((e: any) => selectedIds.has(e.id)))}
        </p>
      )}
    </Dialog>
  );
}

// ─── Main BudgetPage ───────────────────────────────────────────

const GROUP_COLORS: Record<string, string> = {
  necesidades: "var(--color-primary)",
  gustos: "var(--color-warning)",
  ahorro: "var(--color-success)",
};

export default function BudgetPage() {
  const qc = useQueryClient();
  const { month: periodMonth, setMonth: setPeriodMonth, isCurrentMonth } = usePeriod();
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [showQuickConfig, setShowQuickConfig] = useState(false);
  const [editingGroup, setEditingGroup] = useState<BudgetGroup | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<BudgetSummaryItem | null>(null);
  const [editingCategory, setEditingCategory] = useState<BudgetSummaryItem | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [linkingEvent, setLinkingEvent] = useState<BudgetEvent | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<BudgetEvent | null>(null);
  const [deleteEventConfirm, setDeleteEventConfirm] = useState<number | null>(null);

  const {
    data: summary,
    isLoading: loadingSummary,
    isError: summaryError,
    refetch: refetchSummary,
  } = useQuery({
    queryKey: ["budget-summary", periodMonth],
    queryFn: () => getBudgetSummary(periodMonth),
  });

  const {
    data: groups = [],
    isLoading: loadingGroups,
    isError: groupsError,
    refetch: refetchGroups,
  } = useQuery({
    queryKey: ["budget-groups"],
    queryFn: getBudgetGroups,
  });

  const {
    data: events = [],
    isLoading: loadingEvents,
    isError: eventsError,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ["budget-events"],
    queryFn: getBudgetEvents,
  });

  const { data: budgetConfig } = useQuery({
    queryKey: ["budget-config"],
    queryFn: getBudgetConfig,
  });

  const { data: budgets = [] } = useQuery({
    queryKey: ["budgets"],
    queryFn: getBudgets,
  });

  const saveBudgetAmount = useMutation({
    mutationFn: ({ categoryId, amount }: { categoryId: number; amount: number }) => {
      const existing = budgets.find((budget) => budget.category_id === categoryId);
      return existing
        ? updateBudget(existing.id, { amount })
        : createBudget({ category_id: categoryId, amount });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budgets"] });
      qc.invalidateQueries({ queryKey: ["budget-summary"] });
      qc.invalidateQueries({ queryKey: ["budget-suggestions"] });
      qc.invalidateQueries({ queryKey: ["budget-groups"] });
      qc.invalidateQueries({ queryKey: ["categories"] });
    },
  });

  const initGroupsMutation = useMutation({
    mutationFn: (income: number) => initBudgetGroups(income),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["budget-groups"] }),
  });

  const deleteEventMutation = useMutation({
    mutationFn: deleteBudgetEvent,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["budget-events"] }),
  });

  const [incomeInput, setIncomeInput] = useState("");

  const handleInitGroups = () => {
    const income = parseFloat(incomeInput);
    if (income > 0) initGroupsMutation.mutate(income);
  };

  const isLoading = loadingSummary || loadingGroups || loadingEvents;
  const isError = summaryError || groupsError || eventsError;
  const budgetCurrency = summary?.currency ?? "ARS";
  const hasData = Boolean(summary) || groups.length > 0 || events.length > 0;
  const retryAll = () => {
    void refetchSummary();
    void refetchGroups();
    void refetchEvents();
  };

  // Compute KPIs. Spent follows the shared period (summary is month-scoped);
  // the budget envelope itself is monthly and does not change with the month.
  const totalBudget = useMemo(() => groups.reduce((s, g) => s + g.amount, 0), [groups]);
  const totalSpent = useMemo(
    () => summary?.total_spent ?? groups.reduce((s, g) => s + g.spent, 0),
    [summary, groups],
  );
  const totalAvailable = totalBudget - totalSpent;

  // Daily pace vs budget pace, for the selected month
  const [periodYear, periodMonthNumber] = periodMonth.split("-").map(Number);
  const daysInMonth = new Date(periodYear, periodMonthNumber, 0).getDate();
  const dayOfMonth = isCurrentMonth ? new Date().getDate() : daysInMonth;
  const dailyAvg = dayOfMonth > 0 ? totalSpent / dayOfMonth : 0;
  const budgetPace = daysInMonth > 0 ? totalBudget / daysInMonth : 0;
  const paceOk = budgetPace <= 0 || dailyAvg <= budgetPace * 1.1;
  const expectedToday = budgetPace * dayOfMonth;
  const spentPct = totalBudget > 0 ? Math.round((totalSpent / totalBudget) * 100) : 0;
  const monthLabel = formatMonth(periodMonth);
  const groupSplitLabel = budgetConfig?.ahorro_enabled === false ? "60/40" : "50/30/20";

  const groupComparison = useMemo(() => {
    return groups
      .map((group) => {
        const groupCategories = (summary?.categories ?? []).filter(
          (category) => (category.budget_group || "necesidades") === group.name,
        );
        // Parent rows include their children's spending, so summing parents
        // avoids double counting the subcategories.
        const spent =
          groupCategories.length > 0
            ? groupCategories.reduce((sum, category) => sum + category.spent_amount, 0)
            : group.spent;
        const budget = group.amount;
        return {
          key: group.name,
          name: group.display_name,
          color: GROUP_COLORS[group.name] ?? "var(--color-primary)",
          budget,
          spent,
          pct: budget > 0 ? (spent / budget) * 100 : 0,
        };
      })
      .filter((group) => group.budget > 0 || group.spent > 0);
  }, [groups, summary]);

  const groupStatusSummary = Object.entries(
    groupComparison.reduce<Record<string, number>>((counts, group) => {
      const label = budgetStatusForPct(group.pct).label.toLowerCase();
      counts[label] = (counts[label] ?? 0) + 1;
      return counts;
    }, {}),
  )
    .map(([label, count]) => `${count} ${label}`)
    .join(" · ");

  const summaryItems: SummaryItem[] = [
    {
      label: "Presupuestado",
      value: formatMoney(totalBudget, budgetCurrency),
      meta: `${groups.length} ${groups.length === 1 ? "grupo" : "grupos"}`,
    },
    {
      label: "Gastado",
      value: formatMoney(totalSpent, budgetCurrency),
      meta: totalBudget > 0 ? `${spentPct}% del total` : "Sin presupuesto",
    },
    {
      label: "Disponible",
      value: formatMoney(totalAvailable, budgetCurrency),
      meta:
        totalBudget > 0
          ? totalAvailable >= 0
            ? `${Math.max(0, 100 - spentPct)}% restante`
            : "presupuesto excedido"
          : "Sin presupuesto",
      tone: totalAvailable < 0 ? "danger" : "success",
    },
    {
      label: "Promedio diario",
      value: formatMoney(dailyAvg, budgetCurrency),
      meta: `acumulado esperado ${formatMoney(expectedToday, budgetCurrency)}`,
      tone: paceOk ? "default" : "warning",
    },
  ];

  if ((isLoading || isError) && !hasData) {
    return (
      <div className="p-6">
        <QueryState
          isLoading={isLoading}
          isError={isError}
          hasData={hasData}
          onRetry={retryAll}
          errorMessage="No pudimos cargar el presupuesto."
          skeleton={
            <div className="space-y-4">
              <Skeleton className="h-8 w-48" variant="text" />
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[1, 2, 3, 4].map((i) => (
                  <SkeletonCard key={i} lines={2} />
                ))}
              </div>
              <SkeletonCard lines={6} />
            </div>
          }
        >
          <div />
        </QueryState>
      </div>
    );
  }

  return (
    <div className="p-6">
      {isError && (
        <QueryErrorBanner
          message="No pudimos actualizar el presupuesto. Mostramos los últimos datos disponibles."
          onRetry={retryAll}
        />
      )}
      {/* Header */}
      <PageHeader
        title="Presupuesto"
        className="mb-6"
        subtitle={
          <>
            {monthLabel} · Montos en {budgetCurrency} · Grupos {groupSplitLabel}
            {summary?.fx_rate && (
              <span className="block text-[var(--text-tertiary)]">
                Tasa usada: {summary.fx_rate.toLocaleString("es-AR")} {summary.fx_rate_source}
                {summary.fx_rate_date ? ` (${summary.fx_rate_date})` : ""}
              </span>
            )}
          </>
        }
        badge={
          totalBudget > 0 ? (
            <span className="inline-flex items-center rounded-full bg-[var(--color-base-alt)] px-2.5 py-1">
              <BudgetStatusBadge pct={spentPct} />
            </span>
          ) : undefined
        }
        actions={
          <>
            <PeriodNavigator
              month={periodMonth}
              onChange={setPeriodMonth}
              className="max-md:w-full max-md:justify-between"
            />
            <button
              onClick={() => setShowHelp((v) => !v)}
              title="Ayuda sobre presupuestos"
              aria-label="Ayuda sobre presupuestos"
              aria-expanded={showHelp}
              aria-controls="budget-help-panel"
              className={`h-11 w-11 rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] text-lg font-semibold transition-colors shadow-sm ${
                showHelp
                  ? "text-[var(--color-primary-strong)] border-[var(--color-primary)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--color-primary-strong)] hover:border-[var(--color-primary)]"
              }`}
            >
              ?
            </button>
            <button
              onClick={() => setShowQuickConfig(true)}
              className="gnome-btn-primary max-md:flex-1 gap-2"
            >
              <span aria-hidden="true" className="text-base leading-none">
                +
              </span>
              Asignar presupuesto
            </button>
            <ActionMenu
              label="Más acciones de presupuesto"
              items={[
                {
                  label: "Nuevo evento",
                  icon: <SymbolicIcon name="installments" size={14} />,
                  onSelect: () => setShowNewEvent(true),
                },
                {
                  label: "Editar grupos",
                  icon: <SymbolicIcon name="settings" size={14} />,
                  disabled: groups.length === 0,
                  onSelect: () => setEditingGroup(groups[0] ?? null),
                },
              ]}
            />
          </>
        }
      />

      {/* 50/30/20 Groups or Init */}
      {groups.length > 0 ? (
        <>
          <SummaryBar items={summaryItems} ariaLabel="Resumen del presupuesto" className="mb-6" />

          {groupComparison.length > 0 && (
            <ChartCard
              title="Presupuesto vs gasto"
              subtitle={`Por grupo ${groupSplitLabel} · ${monthLabel}`}
              className="mb-6"
              actions={
                <button
                  onClick={() => setShowQuickConfig(true)}
                  className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                >
                  <span className="max-md:hidden">Ver todo lo presupuestado</span>
                  <span className="md:hidden">Ver todo</span> →
                </button>
              }
              legend={
                <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--text-secondary)]">
                  <li className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: "var(--chart-neutral, var(--text-tertiary))" }}
                      aria-hidden="true"
                    />
                    Presupuestado
                  </li>
                  <li className="inline-flex items-center gap-1.5">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: "var(--color-primary)" }}
                      aria-hidden="true"
                    />
                    Gastado
                  </li>
                </ul>
              }
              footer={groupStatusSummary || undefined}
            >
              <div className="space-y-4">
                {groupComparison.map((group) => {
                  const spentWidth = group.budget > 0 ? Math.min(group.pct, 100) : 0;
                  return (
                    <div key={group.key} className="min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                        <div className="flex min-w-0 items-center gap-2">
                          <span
                            className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                            style={{ backgroundColor: group.color }}
                            aria-hidden="true"
                          />
                          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
                            {group.name}
                          </span>
                        </div>
                        <div className="flex flex-shrink-0 items-center gap-2">
                          <span className="text-xs tabular-nums text-[var(--text-tertiary)]">
                            {Math.round(group.pct)}%
                          </span>
                          <BudgetStatusBadge pct={group.pct} />
                        </div>
                      </div>
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-2">
                          <span className="sr-only">Presupuestado</span>
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: group.budget > 0 ? "100%" : "0%",
                                backgroundColor: "var(--chart-neutral, var(--text-tertiary))",
                              }}
                            />
                          </div>
                          <span className="w-28 flex-shrink-0 text-right text-xs tabular-nums whitespace-nowrap text-[var(--text-secondary)]">
                            {formatMoney(group.budget, budgetCurrency)}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="sr-only">Gastado</span>
                          <div className="h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
                            <div
                              className="h-full rounded-full bg-[var(--color-primary)]"
                              style={{ width: `${spentWidth}%` }}
                            />
                          </div>
                          <span className="w-28 flex-shrink-0 text-right text-xs tabular-nums whitespace-nowrap text-[var(--text-secondary)]">
                            {formatMoney(group.spent, budgetCurrency)}
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
                <table className="sr-only">
                  <caption>Presupuesto vs gasto por grupo</caption>
                  <thead>
                    <tr>
                      <th scope="col">Grupo</th>
                      <th scope="col">Presupuestado</th>
                      <th scope="col">Gastado</th>
                      <th scope="col">Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {groupComparison.map((group) => (
                      <tr key={`table-${group.key}`}>
                        <th scope="row">{group.name}</th>
                        <td>{formatMoney(group.budget, budgetCurrency)}</td>
                        <td>{formatMoney(group.spent, budgetCurrency)}</td>
                        <td>{budgetStatusForPct(group.pct).label}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </ChartCard>
          )}

          {/* Category Groups */}
          <div className="mb-6 space-y-4">
            {summary && summary.categories.length > 0 ? (
              <>
                {groups.map((g) => (
                  <CategoryGroupSection
                    key={g.name}
                    name={g.name}
                    displayName={g.display_name}
                    color={GROUP_COLORS[g.name] || "var(--color-primary)"}
                    groupName={g.name}
                    allCategories={summary.categories}
                    onAddBudget={() => setShowQuickConfig(true)}
                    onCategoryClick={setSelectedCategory}
                    onCategoryEdit={setEditingCategory}
                    onCategorySave={async (categoryId, amount) => {
                      await saveBudgetAmount.mutateAsync({ categoryId, amount });
                    }}
                    onEditGroup={() => setEditingGroup(groups[0])}
                  />
                ))}
              </>
            ) : (
              <div className="card p-8 text-center">
                <p className="text-sm text-[var(--text-secondary)] mb-4">
                  No hay presupuestos configurados
                </p>
                <button
                  onClick={() => setShowQuickConfig(true)}
                  className="px-4 py-2 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90"
                >
                  + Agregar primer presupuesto
                </button>
              </div>
            )}
          </div>

          <UnbudgetedSection />

          {/* Events */}
          {events.length > 0 && (
            <div className="mb-6">
              <h2 className="mb-2 text-[15px] font-semibold text-[var(--text-primary)]">
                Eventos temporales
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
                {events.map((event) => (
                  <EventCard
                    key={event.id}
                    event={event}
                    currency={budgetCurrency}
                    onDelete={(id) => setDeleteEventConfirm(id)}
                    onLinkExpenses={setLinkingEvent}
                    onClick={setSelectedEvent}
                  />
                ))}
              </div>
            </div>
          )}
        </>
      ) : (
        /* Init Screen */
        <div className="card p-8 mb-6">
          <div className="text-center mb-6">
            <div className="w-16 h-16 rounded-full bg-[var(--color-primary)]/10 flex items-center justify-center mx-auto mb-4">
              <svg
                width="32"
                height="32"
                viewBox="0 0 24 24"
                fill="none"
                stroke="var(--color-primary)"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M21 12a9 9 0 1 1-9-9" />
                <path d="M21 3v9h-9" />
              </svg>
            </div>
            <h3 className="text-lg font-semibold text-primary mb-2">
              Empezá a controlar tu presupuesto
            </h3>
            <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Definí cuánto querés gastar en cada categoría y la app te avisa cuando te acercás al
              límite.
            </p>
          </div>
          <div
            className={`grid grid-cols-1 sm:grid-cols-${
              budgetConfig?.ahorro_enabled ? 3 : 2
            } gap-4 mb-6`}
          >
            <div className="p-4 rounded-xl border border-[var(--border-color)] text-center">
              <div className="w-10 h-10 rounded-full bg-[var(--color-primary)]/10 flex items-center justify-center mx-auto mb-2">
                <span className="text-[var(--color-primary-strong)] font-bold">
                  {budgetConfig?.ahorro_enabled ? "50%" : "60%"}
                </span>
              </div>
              <p className="text-sm font-semibold text-primary">Necesidades</p>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                Alimentación, Transporte, Salud, Hogar
              </p>
            </div>
            <div className="p-4 rounded-xl border border-[var(--border-color)] text-center">
              <div className="w-10 h-10 rounded-full bg-[var(--color-warning)]/10 flex items-center justify-center mx-auto mb-2">
                <span className="text-[var(--color-warning)] font-bold">
                  {budgetConfig?.ahorro_enabled ? "30%" : "40%"}
                </span>
              </div>
              <p className="text-sm font-semibold text-primary">Gustos</p>
              <p className="text-xs text-[var(--text-tertiary)] mt-1">
                Entretenimiento, Salidas, Ropa
              </p>
            </div>
            {budgetConfig?.ahorro_enabled && (
              <div className="p-4 rounded-xl border border-[var(--border-color)] text-center">
                <div className="w-10 h-10 rounded-full bg-[var(--color-success)]/10 flex items-center justify-center mx-auto mb-2">
                  <span className="text-[var(--color-success-text)] font-bold">20%</span>
                </div>
                <p className="text-sm font-semibold text-primary">Ahorro</p>
                <p className="text-xs text-[var(--text-tertiary)] mt-1">Inversiones, Ahorro</p>
              </div>
            )}
          </div>
          <div className="max-w-lg mx-auto">
            <label
              htmlFor="budget-income"
              className="block text-sm font-medium text-[var(--text-secondary)] mb-2 text-center"
            >
              ¿Cuánto ganás por mes?
            </label>
            <div className="flex items-center gap-2">
              <span className="text-lg text-[var(--text-secondary)]" aria-hidden="true">
                $
              </span>
              <input
                id="budget-income"
                type="number"
                value={incomeInput}
                onChange={(e) => setIncomeInput(e.target.value)}
                aria-label="Ingreso mensual"
                placeholder="500,000"
                className="input flex-1 text-lg py-3"
              />
            </div>
            <button
              onClick={handleInitGroups}
              disabled={!incomeInput || initGroupsMutation.isPending}
              className="w-full mt-4 px-4 py-3 bg-[var(--color-primary)] text-[var(--color-on-primary)] rounded-lg text-sm font-medium hover:opacity-90 disabled:opacity-50"
            >
              {initGroupsMutation.isPending ? "Creando..." : "Crear mi presupuesto"}
            </button>
          </div>
        </div>
      )}

      {/* Modals */}
      {showNewEvent && <NewEventModal onClose={() => setShowNewEvent(false)} />}
      {showQuickConfig && (
        <QuickConfigModal
          onClose={() => setShowQuickConfig(false)}
          onEditCategory={(cat) => {
            setShowQuickConfig(false);
            setEditingCategory(cat);
          }}
        />
      )}
      {editingGroup && <EditGroupModal onClose={() => setEditingGroup(null)} />}
      {selectedCategory && (
        <CategorySidePanel
          category={selectedCategory}
          month={periodMonth}
          onClose={() => setSelectedCategory(null)}
        />
      )}
      {editingCategory && (
        <EditBudgetModal category={editingCategory} onClose={() => setEditingCategory(null)} />
      )}
      {showHelp && (
        <div id="budget-help-panel">
          <BudgetHelpPanel groups={groups} onClose={() => setShowHelp(false)} />
        </div>
      )}
      {linkingEvent && (
        <LinkExpensesModal event={linkingEvent} onClose={() => setLinkingEvent(null)} />
      )}
      {selectedEvent && (
        <EventSidePanel
          event={selectedEvent}
          currency={budgetCurrency}
          onClose={() => setSelectedEvent(null)}
        />
      )}
      <ConfirmDialog
        isOpen={deleteEventConfirm !== null}
        title="Eliminar evento"
        message="Los gastos vinculados se conservan; solo se elimina el evento temporal. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteEventConfirm !== null) deleteEventMutation.mutate(deleteEventConfirm);
          setDeleteEventConfirm(null);
        }}
        onCancel={() => setDeleteEventConfirm(null)}
      />
    </div>
  );
}
