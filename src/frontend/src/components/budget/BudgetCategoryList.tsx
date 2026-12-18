import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateBudgetPlan } from "../../api/client";
import type { BudgetOverviewGroup, BudgetPlanUpdatePayload } from "../../types";
import { formatMoney } from "../../utils/format";
import { showToast } from "../../utils/toast";
import { getCategoryIcon } from "../../utils/categoryIcon";
import SymbolicIcon from "../SymbolicIcon";
import { CurrencyInput } from "../ui/CurrencyInput";
import { BudgetBackendStatusBadge, budgetStatusFromBackend } from "./status";
import type { FlatBudgetCategory } from "./utils";
import {
  budgetApiErrorMessage,
  groupEnvelopeExcess,
  invalidateBudgetQueries,
  mapCategoryGroup,
} from "./utils";

type TabKey = "necesidades" | "gustos" | "sin_presupuesto";

const TABS: { key: TabKey; label: string }[] = [
  { key: "necesidades", label: "Necesidades" },
  { key: "gustos", label: "Gustos" },
  { key: "sin_presupuesto", label: "Sin presupuesto" },
];

function CategoryRow({
  category,
  group,
  currency,
  month,
  editable,
  onOpenCategory,
}: {
  category: FlatBudgetCategory;
  group: BudgetOverviewGroup;
  currency: string;
  month: string;
  editable: boolean;
  onOpenCategory: (category: FlatBudgetCategory) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const planMutation = useMutation({
    mutationFn: (payload: BudgetPlanUpdatePayload) => updateBudgetPlan(payload),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast("Presupuesto actualizado", "success");
    },
  });

  const hasBudget = category.has_budget || category.budget_amount > 0;
  const pct =
    category.budget_amount > 0 ? (category.spent_amount / category.budget_amount) * 100 : 0;
  const icon = getCategoryIcon(category.category_name);
  const barColor =
    category.status === "exceeded"
      ? "var(--color-danger)"
      : category.status === "warning"
        ? "var(--color-warning)"
        : "var(--color-success)";
  const statusMeta = budgetStatusFromBackend(category.status);

  const startEditing = () => {
    setDraft(hasBudget ? category.budget_amount : null);
    setError(null);
    setEditing(true);
  };

  const nextAmount = draft ?? 0;
  const validAmount = Number.isFinite(nextAmount) && nextAmount > 0;
  const groupName = mapCategoryGroup(category.budget_group);
  const previousAmount = category.has_budget ? category.budget_amount : 0;
  const assignedAfter = validAmount
    ? group.budgeted_categories - previousAmount + nextAmount
    : group.budgeted_categories;
  const excess = validAmount ? groupEnvelopeExcess(assignedAfter, group.amount) : 0;

  const save = async (bumpGroup: boolean) => {
    if (!validAmount) {
      setError("Ingresá un monto mayor a cero. Para quitarlo, usá el panel de la categoría.");
      return;
    }
    setError(null);
    const payload: BudgetPlanUpdatePayload = {
      month,
      categories: [
        {
          category_id: category.category_id,
          group_name: groupName,
          amount: nextAmount,
        },
      ],
    };
    if (bumpGroup) {
      payload.groups = { [groupName]: Math.round(assignedAfter * 100) / 100 };
    }
    try {
      await planMutation.mutateAsync(payload);
      setEditing(false);
    } catch (err) {
      setError(budgetApiErrorMessage(err, "No se pudo guardar el presupuesto."));
    }
  };

  if (editing) {
    return (
      <div className="border-b border-[var(--border-color)] p-3 last:border-b-0">
        <div className="flex items-center gap-2.5">
          <span
            className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full"
            style={{ backgroundColor: `${category.category_color}20` }}
          >
            {icon ? (
              <SymbolicIcon name={icon} size={14} />
            ) : (
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: category.category_color }}
              />
            )}
          </span>
          <span className="truncate text-sm font-medium text-[var(--text-primary)]">
            {category.category_name}
          </span>
        </div>
        <div className="mt-3">
          <label
            htmlFor={`quick-budget-${category.category_id}`}
            className="mb-1 block text-xs font-medium text-[var(--text-secondary)]"
          >
            Límite mensual de {category.category_name}
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="min-w-[10rem] flex-1">
              <CurrencyInput
                id={`quick-budget-${category.category_id}`}
                value={draft}
                onChange={(value) => setDraft(value)}
                placeholder="0,00"
              />
            </div>
            <button
              type="button"
              onClick={() => void save(false)}
              disabled={!validAmount || excess > 0 || planMutation.isPending}
              className="gnome-btn-primary min-h-10 px-4 text-sm disabled:opacity-50"
            >
              {planMutation.isPending ? "Guardando…" : "Guardar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setError(null);
              }}
              disabled={planMutation.isPending}
              className="gnome-btn-secondary min-h-10 px-4 text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
          </div>
          {draft !== null && draft <= 0 && (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
              Ingresá un monto mayor a cero.
            </p>
          )}
          {excess > 0 && (
            <div className="mt-2 rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-2.5">
              <p role="alert" className="text-xs font-medium text-[var(--color-danger-text)]">
                Te pasaste {formatMoney(excess, currency)} del sobre de {group.display_name}.
              </p>
              <button
                type="button"
                onClick={() => void save(true)}
                disabled={planMutation.isPending}
                className="mt-2 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline disabled:opacity-50"
              >
                Subir sobre y guardar
              </button>
            </div>
          )}
          {error && (
            <p role="alert" className="mt-2 text-xs text-[var(--color-danger-text)]">
              {error}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-stretch border-b border-[var(--border-color)] last:border-b-0">
      <button
        type="button"
        onClick={() => onOpenCategory(category)}
        aria-label={`Ver detalle de ${category.category_name}`}
        className="min-w-0 flex-1 rounded-lg px-4 py-3 text-left transition-colors hover:bg-[var(--color-base-alt)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/40"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full"
              style={{ backgroundColor: `${category.category_color}20` }}
            >
              {icon ? (
                <SymbolicIcon name={icon} size={14} />
              ) : (
                <span
                  className="h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: category.category_color }}
                />
              )}
            </span>
            <span className="truncate text-sm font-medium text-[var(--text-primary)]">
              {category.category_name}
            </span>
          </div>
          {hasBudget ? (
            <BudgetBackendStatusBadge status={category.status} />
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-tertiary)]">
              <SymbolicIcon name={statusMeta.icon} size={12} />
              Sin presupuesto
            </span>
          )}
        </div>
        <div className="mt-2 flex items-center gap-3 pl-9">
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
            <div
              className="h-full rounded-full transition-all"
              style={{
                width: `${hasBudget ? Math.min(pct, 100) : 0}%`,
                backgroundColor: hasBudget ? barColor : "var(--text-tertiary)",
              }}
            />
          </div>
          <span className="whitespace-nowrap text-xs tabular-nums text-[var(--text-secondary)]">
            {hasBudget ? (
              <>
                {formatMoney(category.spent_amount, currency)} /{" "}
                {formatMoney(category.budget_amount, currency)}
                <span className="ml-1 text-[var(--text-primary)] font-semibold">
                  {Math.round(pct)}%
                </span>
              </>
            ) : (
              <>{formatMoney(category.spent_amount, currency)} gastados</>
            )}
          </span>
        </div>
      </button>
      {editable && (
        <button
          type="button"
          onClick={startEditing}
          aria-label={`Editar presupuesto de ${category.category_name}`}
          title={`Editar presupuesto de ${category.category_name}`}
          className="flex min-w-11 items-center justify-center px-2 text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-primary)]/10 hover:text-[var(--color-primary-strong)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/40"
        >
          <SymbolicIcon name="pencil" size={14} />
        </button>
      )}
    </div>
  );
}

export default function BudgetCategoryList({
  categories,
  groups,
  currency,
  month,
  editable,
  onOpenCategory,
}: {
  categories: FlatBudgetCategory[];
  groups: BudgetOverviewGroup[];
  currency: string;
  month: string;
  editable: boolean;
  onOpenCategory: (category: FlatBudgetCategory) => void;
}) {
  const [tab, setTab] = useState<TabKey>("necesidades");

  const needs = categories.filter(
    (category) =>
      (category.has_budget || category.budget_amount > 0) &&
      mapCategoryGroup(category.budget_group) === "necesidades",
  );
  const wants = categories.filter(
    (category) =>
      (category.has_budget || category.budget_amount > 0) &&
      mapCategoryGroup(category.budget_group) === "gustos",
  );
  const unbudgeted = categories.filter(
    (category) => !category.has_budget && category.budget_amount <= 0,
  );

  const rows = tab === "necesidades" ? needs : tab === "gustos" ? wants : unbudgeted;
  const defaultGroup = tab === "gustos" ? "gustos" : "necesidades";

  return (
    <section aria-label="Categorías del presupuesto" className="min-w-0">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Categorías</h2>
      </div>
      <div className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)]">
        <div
          role="tablist"
          aria-label="Categorías por grupo"
          className="flex overflow-x-auto border-b border-[var(--border-color)] px-2"
        >
          {TABS.map((item) => {
            const selected = tab === item.key;
            const count =
              item.key === "necesidades"
                ? needs.length
                : item.key === "gustos"
                  ? wants.length
                  : unbudgeted.length;
            return (
              <button
                key={item.key}
                type="button"
                role="tab"
                id={`budget-tab-${item.key}`}
                aria-selected={selected}
                aria-controls="budget-category-panel"
                tabIndex={selected ? 0 : -1}
                onClick={() => setTab(item.key)}
                className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/40 ${
                  selected
                    ? "border-[var(--color-primary)] text-[var(--color-primary-strong)]"
                    : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {item.label}
                <span className="ml-1.5 text-xs text-[var(--text-tertiary)]" aria-hidden="true">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <div role="tabpanel" id="budget-category-panel" aria-labelledby={`budget-tab-${tab}`}>
          {rows.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-[var(--text-tertiary)]">
              {tab === "sin_presupuesto"
                ? "No hay categorías sin presupuesto."
                : "No hay categorías con presupuesto en este grupo."}
            </p>
          ) : (
            rows.map((category) => {
              const groupName =
                tab === "sin_presupuesto"
                  ? mapCategoryGroup(category.budget_group)
                  : mapCategoryGroup(category.budget_group);
              const group =
                groups.find((item) => item.name === groupName) ??
                groups.find((item) => item.name === defaultGroup);
              if (!group) return null;
              return (
                <CategoryRow
                  key={category.category_id}
                  category={category}
                  group={group}
                  currency={currency}
                  month={month}
                  editable={editable}
                  onOpenCategory={onOpenCategory}
                />
              );
            })
          )}
        </div>
      </div>
    </section>
  );
}
