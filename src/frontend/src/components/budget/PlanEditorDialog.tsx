import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateBudgetPlan } from "../../api/client";
import type {
  BudgetOverviewResponse,
  BudgetPlanGroupName,
  BudgetPlanUpdatePayload,
  BudgetSuggestion,
  Category,
} from "../../types";
import { formatMoney } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import { showToast } from "../../utils/toast";
import { getCategoryIcon } from "../../utils/categoryIcon";
import SymbolicIcon from "../SymbolicIcon";
import Dialog from "../ui/Dialog";
import Field from "../ui/Field";
import { CurrencyInput } from "../ui/CurrencyInput";
import {
  budgetApiErrorMessage,
  flattenBudgetCategories,
  formatPercentage,
  groupEnvelopeExcess,
  invalidateBudgetQueries,
  mapCategoryGroup,
  normalizeBudgetGroups,
} from "./utils";

type EditorGroup = "necesidades" | "gustos";

interface PlanCategoryRow {
  category_id: number;
  category_name: string;
  category_color: string;
  group_name: EditorGroup;
  amount: number | null;
  active: boolean;
}

type RowOverride = Partial<Pick<PlanCategoryRow, "amount" | "active" | "group_name">>;

function buildBaseRows(
  overview: BudgetOverviewResponse,
  suggestions: BudgetSuggestion[],
  catalog: Category[],
): PlanCategoryRow[] {
  const map = new Map<number, PlanCategoryRow>();
  const flat = flattenBudgetCategories(overview.categories);
  for (const category of flat) {
    const budgeted = category.has_budget || category.budget_amount > 0;
    map.set(category.category_id, {
      category_id: category.category_id,
      category_name: category.category_name,
      category_color: category.category_color,
      group_name: mapCategoryGroup(category.budget_group),
      amount: budgeted ? category.budget_amount : null,
      active: budgeted,
    });
  }

  const catalogById = new Map(catalog.map((category) => [category.id, category]));
  for (const suggestion of suggestions) {
    const catalogCategory = catalogById.get(suggestion.category_id);
    const existing = map.get(suggestion.category_id);
    if (existing) {
      if (!overview.has_plan && !existing.active) {
        existing.active = true;
        existing.amount = suggestion.suggested;
      }
      continue;
    }
    map.set(suggestion.category_id, {
      category_id: suggestion.category_id,
      category_name: suggestion.category_name,
      category_color: suggestion.category_color,
      group_name: mapCategoryGroup(catalogCategory?.budget_group),
      amount: overview.has_plan ? null : suggestion.suggested,
      active: !overview.has_plan,
    });
  }

  const parentIds = new Set(
    catalog
      .map((category) => category.parent_id)
      .filter((parentId): parentId is number => parentId !== null && parentId !== undefined),
  );
  for (const category of catalog) {
    if (map.has(category.id) || parentIds.has(category.id)) continue;
    map.set(category.id, {
      category_id: category.id,
      category_name: category.name,
      category_color: category.color,
      group_name: mapCategoryGroup(category.budget_group),
      amount: null,
      active: false,
    });
  }

  return [...map.values()].sort((a, b) => a.category_name.localeCompare(b.category_name));
}

function GroupDistribution({
  groupName,
  displayName,
  rows,
  currency,
  groupAmount,
  onAmountChange,
  onRemoveCategory,
  onAddCategory,
  onBumpGroup,
}: {
  groupName: EditorGroup;
  displayName: string;
  rows: PlanCategoryRow[];
  currency: string;
  groupAmount: number;
  onAmountChange: (categoryId: number, amount: number | null) => void;
  onRemoveCategory: (categoryId: number) => void;
  onAddCategory: (row: PlanCategoryRow) => void;
  onBumpGroup: (groupName: EditorGroup, amount: number) => void;
}) {
  const [addOpen, setAddOpen] = useState(false);
  const activeRows = rows.filter((row) => row.active && row.group_name === groupName);
  const availableRows = rows.filter((row) => !row.active && row.group_name === groupName);
  const assigned = activeRows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const excess = groupEnvelopeExcess(assigned, groupAmount);
  const unassigned = Math.max(0, groupAmount - assigned);

  return (
    <section aria-label={`Distribución de ${displayName}`} className="min-w-0 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">{displayName}</h3>
        <span className="text-xs text-[var(--text-tertiary)]">
          {activeRows.length} {activeRows.length === 1 ? "categoría" : "categorías"}
        </span>
      </div>

      {activeRows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--border-color)] px-3 py-3 text-xs text-[var(--text-tertiary)]">
          Todavía no hay presupuestos en {displayName}.
        </p>
      ) : (
        <div className="overflow-hidden rounded-lg border border-[var(--border-color)]">
          {activeRows.map((row) => {
            const icon = getCategoryIcon(row.category_name);
            return (
              <div
                key={row.category_id}
                className="flex items-center gap-2 border-b border-[var(--border-color)] px-3 py-2 last:border-b-0"
              >
                <span
                  className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full"
                  style={{ backgroundColor: `${row.category_color}20` }}
                >
                  {icon ? (
                    <SymbolicIcon name={icon} size={14} />
                  ) : (
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: row.category_color }}
                    />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm text-[var(--text-primary)]">
                  {row.category_name}
                </span>
                <label htmlFor={`plan-cat-${row.category_id}`} className="sr-only">
                  Monto de {row.category_name}
                </label>
                <div className="w-36">
                  <CurrencyInput
                    id={`plan-cat-${row.category_id}`}
                    value={row.amount}
                    onChange={(value) => onAmountChange(row.category_id, value)}
                    placeholder="0,00"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveCategory(row.category_id)}
                  aria-label={`Quitar presupuesto de ${row.category_name}`}
                  title={`Quitar presupuesto de ${row.category_name}`}
                  className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-danger)]/10 hover:text-[var(--color-danger-text)]"
                >
                  <SymbolicIcon name="trash" size={14} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-xs text-[var(--text-secondary)]">
        Asignado {formatMoney(assigned, currency)} de {formatMoney(groupAmount, currency)} · Sin
        asignar {formatMoney(unassigned, currency)}
      </p>
      {excess > 0 && (
        <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-2.5">
          <p role="alert" className="text-xs font-medium text-[var(--color-danger-text)]">
            Te pasaste {formatMoney(excess, currency)} del sobre de {displayName}.
          </p>
          <button
            type="button"
            onClick={() => onBumpGroup(groupName, assigned)}
            className="mt-2 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline"
          >
            Subir sobre a {formatMoney(assigned, currency)}
          </button>
        </div>
      )}

      {availableRows.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setAddOpen((open) => !open)}
            aria-expanded={addOpen}
            className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Agregar categoría a {displayName}
          </button>
          {addOpen && (
            <div className="mt-2 flex flex-wrap gap-2">
              {availableRows.map((row) => (
                <button
                  key={row.category_id}
                  type="button"
                  onClick={() => {
                    onAddCategory(row);
                    setAddOpen(false);
                  }}
                  className="rounded-full border border-[var(--border-color)] px-3 py-1.5 text-xs text-[var(--text-primary)] transition-colors hover:bg-[var(--color-base-alt)]"
                >
                  Agregar {row.category_name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function PlanEditorDialog({
  overview,
  suggestions,
  categories,
  onClose,
}: {
  overview: BudgetOverviewResponse;
  suggestions: BudgetSuggestion[];
  categories: Category[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const groups = useMemo(() => normalizeBudgetGroups(overview.groups), [overview.groups]);
  const [groupAmounts, setGroupAmounts] = useState<Record<BudgetPlanGroupName, number>>(() => {
    const initial: Record<BudgetPlanGroupName, number> = {
      necesidades: 0,
      gustos: 0,
      ahorro: 0,
    };
    for (const group of groups) initial[group.name] = group.amount;
    return initial;
  });
  const [overrides, setOverrides] = useState<Record<number, RowOverride>>({});
  const [error, setError] = useState<string | null>(null);

  const baseRows = useMemo(
    () => buildBaseRows(overview, suggestions, categories),
    [overview, suggestions, categories],
  );
  const rows = useMemo(
    () =>
      baseRows.map((row) => ({
        ...row,
        ...overrides[row.category_id],
      })),
    [baseRows, overrides],
  );
  const initiallyBudgetedIds = useMemo(
    () =>
      new Set(
        flattenBudgetCategories(overview.categories)
          .filter((category) => category.has_budget || category.budget_amount > 0)
          .map((category) => category.category_id),
      ),
    [overview.categories],
  );

  const total = groupAmounts.necesidades + groupAmounts.gustos + groupAmounts.ahorro;
  const pctOf = (name: BudgetPlanGroupName) => (total > 0 ? (groupAmounts[name] / total) * 100 : 0);

  const mutation = useMutation({
    mutationFn: (payload: BudgetPlanUpdatePayload) => updateBudgetPlan(payload),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast(overview.has_plan ? "Plan actualizado" : "Plan del mes creado", "success");
      onClose();
    },
  });

  const updateRow = (categoryId: number, patch: RowOverride) => {
    setOverrides((prev) => ({
      ...prev,
      [categoryId]: { ...prev[categoryId], ...patch },
    }));
  };

  const assignedFor = (groupName: EditorGroup) =>
    rows
      .filter((row) => row.active && row.group_name === groupName)
      .reduce((sum, row) => sum + (row.amount ?? 0), 0);
  const needsExcess = groupEnvelopeExcess(assignedFor("necesidades"), groupAmounts.necesidades);
  const wantsExcess = groupEnvelopeExcess(assignedFor("gustos"), groupAmounts.gustos);
  const hasExcess = needsExcess > 0 || wantsExcess > 0;

  const submit = async () => {
    setError(null);
    const payload: BudgetPlanUpdatePayload = {
      month: overview.month,
      groups: {
        necesidades: groupAmounts.necesidades,
        gustos: groupAmounts.gustos,
        ahorro: groupAmounts.ahorro,
      },
      categories: rows
        .filter((row) => row.active || initiallyBudgetedIds.has(row.category_id))
        .map((row) => ({
          category_id: row.category_id,
          group_name: row.group_name,
          amount: row.active && (row.amount ?? 0) > 0 ? row.amount : null,
        })),
    };
    try {
      await mutation.mutateAsync(payload);
    } catch (err) {
      setError(budgetApiErrorMessage(err, "No se pudo guardar el plan."));
    }
  };

  const groupLabel = (name: BudgetPlanGroupName): string => {
    if (name === "ahorro") return "Ahorro · 20%";
    return (
      groups.find((group) => group.name === name)?.display_name ??
      (name === "necesidades" ? "Necesidades" : "Gustos")
    );
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      title="Editar plan"
      description={`${formatMonth(overview.month)} · Montos en ${overview.currency}. La regla 50/30/20 es orientativa y el 20% no se reparte entre categorías.`}
      size="2xl"
      closeLabel="Cerrar editor de plan"
      footer={
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={mutation.isPending}
            className="gnome-btn-secondary text-sm disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={hasExcess || mutation.isPending}
            className="gnome-btn-primary text-sm disabled:opacity-50"
          >
            {mutation.isPending ? "Guardando…" : "Guardar"}
          </button>
        </div>
      }
    >
      <div className="space-y-6">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-3 py-2 text-sm text-[var(--color-danger-text)]"
          >
            {error}
          </div>
        )}
        {!overview.has_plan && (
          <p className="rounded-lg border border-[var(--border-color)] bg-[var(--color-base)] px-3 py-2 text-xs text-[var(--text-secondary)]">
            Armá el plan del mes definiendo los tres sobres. La regla 50/30/20 es orientativa.
          </p>
        )}

        <section aria-label="Sobres del plan" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {(["necesidades", "gustos", "ahorro"] as const).map((name) => (
            <div
              key={name}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--color-base)] p-3"
            >
              <Field label={groupLabel(name)} id={`plan-group-${name}`}>
                <CurrencyInput
                  id={`plan-group-${name}`}
                  value={groupAmounts[name] > 0 ? groupAmounts[name] : null}
                  onChange={(value) =>
                    setGroupAmounts((prev) => ({
                      ...prev,
                      [name]: value ?? 0,
                    }))
                  }
                  placeholder="0,00"
                />
              </Field>
              <p className="mt-2 text-xs text-[var(--text-tertiary)]">
                {formatPercentage(pctOf(name), 1)} del total
              </p>
            </div>
          ))}
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {(["necesidades", "gustos"] as const).map((groupName) => (
            <GroupDistribution
              key={groupName}
              groupName={groupName}
              displayName={
                groups.find((group) => group.name === groupName)?.display_name ??
                (groupName === "necesidades" ? "Necesidades" : "Gustos")
              }
              rows={rows}
              currency={overview.currency}
              groupAmount={groupAmounts[groupName]}
              onAmountChange={(categoryId, amount) => {
                updateRow(categoryId, { amount: amount !== null && amount > 0 ? amount : null });
              }}
              onRemoveCategory={(categoryId) =>
                updateRow(categoryId, { amount: null, active: false })
              }
              onAddCategory={(row) => {
                const suggestion = suggestions.find((item) => item.category_id === row.category_id);
                updateRow(row.category_id, {
                  active: true,
                  amount: suggestion?.suggested ?? null,
                });
              }}
              onBumpGroup={(name, amount) =>
                setGroupAmounts((prev) => ({ ...prev, [name]: amount }))
              }
            />
          ))}
        </div>

        <div className="flex flex-wrap gap-4 border-t border-[var(--border-color)] pt-4 text-xs text-[var(--text-secondary)]">
          <span>
            Necesidades{" "}
            <strong className="text-[var(--text-primary)]">
              {formatMoney(groupAmounts.necesidades, overview.currency)}
            </strong>
          </span>
          <span>
            Gustos{" "}
            <strong className="text-[var(--text-primary)]">
              {formatMoney(groupAmounts.gustos, overview.currency)}
            </strong>
          </span>
          <span>
            Ahorro · 20%{" "}
            <strong className="text-[var(--text-primary)]">
              {formatMoney(groupAmounts.ahorro, overview.currency)}
            </strong>
          </span>
        </div>
      </div>
    </Dialog>
  );
}
