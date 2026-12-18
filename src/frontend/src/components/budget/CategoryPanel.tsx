import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getExpenses, updateBudgetPlan } from "../../api/client";
import type { BudgetOverviewGroup, BudgetPlanUpdatePayload } from "../../types";
import { formatDateDMY, formatMoney, formatMoneyTotals } from "../../utils/format";
import { showToast } from "../../utils/toast";
import { getCategoryIcon } from "../../utils/categoryIcon";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import SymbolicIcon from "../SymbolicIcon";
import { ConfirmDialog } from "../ConfirmDialog";
import Field from "../ui/Field";
import { Select } from "../ui/Select";
import { CurrencyInput } from "../ui/CurrencyInput";
import type { FlatBudgetCategory } from "./utils";
import {
  budgetApiErrorMessage,
  groupEnvelopeExcess,
  invalidateBudgetQueries,
  mapCategoryGroup,
  parseAlertLevels,
} from "./utils";

export default function CategoryPanel({
  category,
  month,
  currency,
  editable,
  groups,
  onClose,
}: {
  category: FlatBudgetCategory;
  month: string;
  currency: string;
  editable: boolean;
  groups: BudgetOverviewGroup[];
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const trapRef = useFocusTrap(true, onClose);
  const currencyCode = category.currency ?? currency;
  const icon = getCategoryIcon(category.category_name);

  const categoryIds = useMemo(
    () => [
      category.category_id,
      ...category.children
        .map((child) => child.category_id)
        .filter((id): id is number => id !== null),
    ],
    [category],
  );

  const {
    data: expenses = [],
    isLoading: loadingExpenses,
    isError: expensesError,
  } = useQuery({
    queryKey: ["budget-category-expenses", month, categoryIds.join(",")],
    queryFn: () => getExpenses({ category_ids: categoryIds.join(","), month }),
    enabled: categoryIds.length > 0,
  });

  const hasBudget = category.has_budget || category.budget_amount > 0;
  const initialGroup = mapCategoryGroup(category.budget_group);
  const [amount, setAmount] = useState<number | null>(hasBudget ? category.budget_amount : null);
  const [levelsText, setLevelsText] = useState<string | null>(null);
  const [levelsDirty, setLevelsDirty] = useState(false);
  const [groupValue, setGroupValue] = useState<string>(initialGroup);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const levelsFallback = category.alert_thresholds?.length
    ? category.alert_thresholds.map((level) => Math.round(level * 100)).join(", ")
    : "75, 90, 100";
  const levelsValue = levelsText ?? levelsFallback;
  const parsedLevels = parseAlertLevels(levelsValue);
  const targetGroupName = groupValue === "gustos" ? "gustos" : "necesidades";
  const fallbackGroup: BudgetOverviewGroup = {
    name: targetGroupName,
    display_name: targetGroupName === "gustos" ? "Gustos" : "Necesidades",
    amount: 0,
    percentage: 0,
    spent: 0,
    status: "no_budget",
    budgeted_categories: 0,
    unassigned: 0,
  };
  const targetGroup =
    groups.find((group) => group.name === targetGroupName) ??
    groups.find((group) => group.name === "necesidades") ??
    groups[0] ??
    fallbackGroup;
  const newAmount = amount ?? 0;
  const oldBudget = category.has_budget ? category.budget_amount : 0;
  const assignedAfter =
    targetGroupName === initialGroup
      ? targetGroup.budgeted_categories - oldBudget + newAmount
      : targetGroup.budgeted_categories + newAmount;
  const excess = newAmount > 0 ? groupEnvelopeExcess(assignedAfter, targetGroup.amount) : 0;

  const saveMutation = useMutation({
    mutationFn: (payload: BudgetPlanUpdatePayload) => updateBudgetPlan(payload),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast("Categoría actualizada", "success");
      onClose();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (payload: BudgetPlanUpdatePayload) => updateBudgetPlan(payload),
    onSuccess: () => {
      invalidateBudgetQueries(queryClient);
      showToast("Presupuesto eliminado", "success");
      onClose();
    },
  });

  const buildPayload = (bumpGroup: boolean): BudgetPlanUpdatePayload => {
    const categoryUpdate: NonNullable<BudgetPlanUpdatePayload["categories"]>[number] = {
      category_id: category.category_id,
      group_name: targetGroupName,
      amount: newAmount > 0 ? newAmount : null,
    };
    if (levelsDirty && parsedLevels) {
      categoryUpdate.alert_thresholds = parsedLevels;
    }
    const payload: BudgetPlanUpdatePayload = {
      month,
      categories: [categoryUpdate],
    };
    if (bumpGroup) {
      payload.groups = { [targetGroupName]: Math.round(assignedAfter * 100) / 100 };
    }
    return payload;
  };

  const save = async (bumpGroup: boolean) => {
    if (levelsDirty && !parsedLevels) {
      setError("Niveles inválidos: ej. 75, 90, 100 (1-5 valores entre 1 y 200)");
      return;
    }
    setError(null);
    try {
      await saveMutation.mutateAsync(buildPayload(bumpGroup));
    } catch (err) {
      setError(budgetApiErrorMessage(err, "No se pudo guardar el presupuesto."));
    }
  };

  const removeBudget = async () => {
    setConfirmDelete(false);
    setError(null);
    try {
      await deleteMutation.mutateAsync({
        month,
        categories: [{ category_id: category.category_id, amount: null }],
      });
    } catch (err) {
      setError(budgetApiErrorMessage(err, "No se pudo eliminar el presupuesto."));
    }
  };

  const remaining = category.budget_amount - category.spent_amount;
  const ratioPct =
    category.budget_amount > 0
      ? Math.min((category.spent_amount / category.budget_amount) * 100, 100)
      : 0;
  const groupDisplayName =
    targetGroup?.display_name ?? (targetGroupName === "gustos" ? "Gustos" : "Necesidades");
  const readOnlyGroup = initialGroup === "gustos" ? "Gustos" : "Necesidades";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" onClick={onClose} />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-category-title"
        className="relative flex w-full max-w-md flex-col overflow-y-auto border-l border-[var(--border-color)] bg-[var(--color-surface)] shadow-xl animate-slide-in"
      >
        <div className="sticky top-0 z-10 border-b border-[var(--border-color)] bg-[var(--color-surface)] px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full"
                style={{ backgroundColor: `${category.category_color}20` }}
              >
                {icon ? (
                  <SymbolicIcon name={icon} size={16} />
                ) : (
                  <span
                    className="h-2.5 w-2.5 rounded-full"
                    style={{ backgroundColor: category.category_color }}
                  />
                )}
              </span>
              <div className="min-w-0">
                <h2
                  id="budget-category-title"
                  className="truncate text-base font-semibold text-[var(--text-primary)]"
                >
                  {category.category_name}
                </h2>
                <p className="text-xs text-[var(--text-secondary)]">
                  {hasBudget
                    ? remaining >= 0
                      ? `${formatMoney(remaining, currencyCode)} restantes de ${formatMoney(
                          category.budget_amount,
                          currencyCode,
                        )}`
                      : `${formatMoney(Math.abs(remaining), currencyCode)} sobre ${formatMoney(
                          category.budget_amount,
                          currencyCode,
                        )}`
                    : `Sin presupuesto · ${formatMoney(category.spent_amount, currencyCode)} gastados`}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de categoría"
              className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-base-alt)]"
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

        <div className="space-y-5 px-5 py-4">
          <section aria-label="Resumen de la categoría" className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Gastado este mes</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(category.spent_amount, currencyCode)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Promedio mensual</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {formatMoney(category.avg_monthly, currencyCode)}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Meses con datos</p>
                <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
                  {category.months_with_data}
                  {category.months_with_data < 3 && (
                    <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-medium text-[var(--text-tertiary)]">
                      Evidencia limitada
                    </span>
                  )}
                </p>
              </div>
              <div className="rounded-lg border border-[var(--border-color)] p-3">
                <p className="text-xs text-[var(--text-tertiary)]">Consumo</p>
                <p className="mt-1 text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                  {hasBudget ? `${Math.round(ratioPct)}% del presupuesto` : "Sin presupuesto"}
                </p>
              </div>
            </div>
            {hasBudget && (
              <div className="h-2 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${ratioPct}%`,
                    backgroundColor:
                      ratioPct >= 100
                        ? "var(--color-danger)"
                        : ratioPct >= 80
                          ? "var(--color-warning)"
                          : "var(--color-success)",
                  }}
                />
              </div>
            )}
          </section>

          <section aria-label="Ajustes de la categoría" className="space-y-3">
            {editable ? (
              <>
                <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                  Presupuesto mensual
                </h3>
                <Field label="Límite mensual" id="category-budget-amount">
                  <CurrencyInput
                    id="category-budget-amount"
                    value={amount}
                    onChange={(value) => setAmount(value)}
                    placeholder="0,00"
                  />
                </Field>
                {category.avg_monthly > 0 && (
                  <button
                    type="button"
                    onClick={() => setAmount(Math.round(category.avg_monthly))}
                    className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                  >
                    Usar promedio {formatMoney(category.avg_monthly, currencyCode)}
                  </button>
                )}
                <Field
                  label="Niveles de alerta (% del límite)"
                  id="category-alert-levels"
                  help="Avisos al cruzar cada nivel. Ej: 75, 90, 100 (1 a 5 valores)."
                  error={
                    levelsText !== null && !parsedLevels
                      ? "Niveles inválidos: ej. 75, 90, 100 (1-5 valores entre 1 y 200)"
                      : undefined
                  }
                >
                  <input
                    id="category-alert-levels"
                    type="text"
                    value={levelsValue}
                    onChange={(event) => {
                      setLevelsDirty(true);
                      setLevelsText(event.target.value);
                    }}
                    placeholder="75, 90, 100"
                    className="input w-full"
                  />
                </Field>
                <Field label="Grupo" id="category-budget-group">
                  <Select
                    id="category-budget-group"
                    value={groupValue}
                    onChange={setGroupValue}
                    options={[
                      { value: "necesidades", label: "Necesidades" },
                      { value: "gustos", label: "Gustos" },
                    ]}
                  />
                </Field>
                {excess > 0 && targetGroup && (
                  <div className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 p-2.5">
                    <p role="alert" className="text-xs font-medium text-[var(--color-danger-text)]">
                      Te pasaste {formatMoney(excess, currencyCode)} del sobre de {groupDisplayName}
                      .
                    </p>
                    <button
                      type="button"
                      onClick={() => void save(true)}
                      disabled={saveMutation.isPending}
                      className="mt-2 text-xs font-semibold text-[var(--color-primary-strong)] hover:underline disabled:opacity-50"
                    >
                      Subir sobre y guardar
                    </button>
                  </div>
                )}
                {error && (
                  <p role="alert" className="text-xs text-[var(--color-danger-text)]">
                    {error}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void save(false)}
                    disabled={saveMutation.isPending || !parsedLevels || excess > 0}
                    className="gnome-btn-primary text-sm disabled:opacity-50"
                  >
                    {saveMutation.isPending ? "Guardando…" : "Guardar"}
                  </button>
                  {hasBudget && (
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(true)}
                      disabled={deleteMutation.isPending || saveMutation.isPending}
                      className="gnome-btn-outline-danger text-sm disabled:opacity-50"
                    >
                      Eliminar presupuesto
                    </button>
                  )}
                </div>
              </>
            ) : (
              <div className="space-y-2 rounded-lg border border-[var(--border-color)] bg-[var(--color-base)] p-3 text-sm">
                <p className="font-medium text-[var(--text-primary)]">Mes cerrado: solo lectura</p>
                <p className="text-xs text-[var(--text-secondary)]">
                  El plan de los meses pasados no se modifica.
                </p>
                <div className="flex justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Grupo</span>
                  <span className="font-medium text-[var(--text-primary)]">{readOnlyGroup}</span>
                </div>
                <div className="flex justify-between gap-2 text-xs text-[var(--text-secondary)]">
                  <span>Niveles de alerta</span>
                  <span className="font-medium text-[var(--text-primary)]">{levelsFallback}%</span>
                </div>
              </div>
            )}
          </section>

          <section aria-label="Gastos del mes" className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--text-primary)]">Gastos del mes</h3>
            {loadingExpenses ? (
              <p className="py-4 text-center text-xs text-[var(--text-tertiary)]">
                Cargando gastos...
              </p>
            ) : expensesError ? (
              <p role="alert" className="py-4 text-center text-xs text-[var(--color-danger-text)]">
                No pudimos cargar los gastos de esta categoría.
              </p>
            ) : expenses.length === 0 ? (
              <p className="py-4 text-center text-xs text-[var(--text-tertiary)]">
                No hay gastos en esta categoría este mes
              </p>
            ) : (
              <div className="space-y-1">
                {expenses.map((expense) => (
                  <div
                    key={expense.id}
                    className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] py-2 last:border-b-0"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-[var(--text-primary)]">
                        {expense.description}
                      </p>
                      <p className="text-xs text-[var(--text-tertiary)]">
                        {formatDateDMY(expense.date, expense.date)}
                      </p>
                    </div>
                    <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-[var(--text-primary)]">
                      {formatMoney(expense.amount, expense.currency)}
                    </p>
                  </div>
                ))}
                <div className="flex justify-between pt-2 text-sm font-semibold">
                  <span className="text-[var(--text-secondary)]">Total</span>
                  <span className="text-[var(--text-primary)]">{formatMoneyTotals(expenses)}</span>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
      <ConfirmDialog
        isOpen={confirmDelete}
        title="Eliminar presupuesto"
        message={`¿Eliminar el límite de ${category.category_name}? Los gastos se conservan.`}
        confirmLabel="Eliminar"
        onConfirm={() => void removeBudget()}
        onCancel={() => setConfirmDelete(false)}
        pending={deleteMutation.isPending}
      />
    </div>
  );
}
