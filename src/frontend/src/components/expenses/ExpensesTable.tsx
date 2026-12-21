import { Fragment, useEffect, useRef } from "react";
import type { SuggestionItem } from "../../api/client";
import type { SortDir, SortField } from "../../hooks/useExpenseSort";
import type { Expense } from "../../types";
import { formatDateDMY, SortIcon } from "../../utils/format";
import EmptyState from "../ui/EmptyState";
import { SkeletonRow } from "../ui/Skeleton";
import { ExpenseRow } from "./ExpenseRow";

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        title={label}
        className="h-4 w-4 cursor-pointer accent-[var(--color-primary)]"
      />
    </label>
  );
}

function SortableHeader({
  field,
  label,
  className,
  sort,
  onSort,
}: {
  field: SortField;
  label: string;
  className: string;
  sort: { field: SortField; dir: SortDir };
  onSort: (field: SortField) => void;
}) {
  const active = sort.field === field;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex w-full items-center gap-1 text-left"
      >
        {label} <SortIcon field={field} sort={sort} />
      </button>
    </th>
  );
}

interface ExpensesTableProps {
  expenses: Expense[];
  sortedExpenses: Expense[];
  isLoading: boolean;
  activeFiltersCount: number;
  onClearFilters: () => void;
  onCreateExpense: () => void;
  sort: { field: SortField; dir: SortDir };
  onSort: (field: SortField) => void;
  selectedIds: Set<number>;
  onToggleRowSelection: (id: number, shiftKey: boolean) => void;
  allVisibleSelected: boolean;
  someVisibleSelected: boolean;
  onSelectAllChange: (checked: boolean) => void;
  onOpenDetail: (expense: Expense) => void;
  onQuickEdit: (expenseId: number, type: "category" | "cuenta", rect: DOMRect) => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  showSuggestions: boolean;
  suggestionsByExpenseId: Map<number, SuggestionItem>;
  onApproveSuggestion: (suggestion: SuggestionItem) => Promise<void> | void;
  onRejectSuggestion: (suggestion: SuggestionItem) => Promise<void> | void;
}

/** The expenses table: header, loading/empty states, date groups and rows. */
export function ExpensesTable({
  expenses,
  sortedExpenses,
  isLoading,
  activeFiltersCount,
  onClearFilters,
  onCreateExpense,
  sort,
  onSort,
  selectedIds,
  onToggleRowSelection,
  allVisibleSelected,
  someVisibleSelected,
  onSelectAllChange,
  onOpenDetail,
  onQuickEdit,
  onEdit,
  onDelete,
  showSuggestions,
  suggestionsByExpenseId,
  onApproveSuggestion,
  onRejectSuggestion,
}: ExpensesTableProps) {
  const thClass = (field: SortField) =>
    `px-4 py-3 text-left cursor-pointer select-none hover:bg-[var(--color-base-alt)] whitespace-nowrap text-xs font-medium text-[var(--text-secondary)] uppercase ${
      sort.field === field ? "text-[var(--color-primary-strong)]" : ""
    }`;

  return (
    <div className="overflow-x-auto">
      <table className="w-full">
        <thead className="bg-[var(--color-surface)] border-b border-[var(--border-color)]">
          <tr>
            <th className="w-12 px-0 py-1 text-center">
              <SelectAllCheckbox
                checked={allVisibleSelected}
                indeterminate={someVisibleSelected}
                onChange={onSelectAllChange}
                label={
                  allVisibleSelected
                    ? "Deseleccionar los gastos visibles"
                    : "Seleccionar los gastos visibles"
                }
              />
            </th>
            <SortableHeader
              field="date"
              label="Fecha"
              className={thClass("date") + " hidden sm:table-cell"}
              sort={sort}
              onSort={onSort}
            />
            <th className="px-4 py-3 text-left text-xs font-medium text-[var(--text-secondary)] uppercase">
              Descripción
            </th>
            <SortableHeader
              field="category"
              label="Categoría"
              className={thClass("category") + " hidden sm:table-cell"}
              sort={sort}
              onSort={onSort}
            />
            <th className="px-3 py-3 text-left text-xs font-medium text-[var(--text-secondary)] uppercase hidden md:table-cell">
              Cuenta
            </th>
            <SortableHeader
              field="amount"
              label="Monto"
              className={thClass("amount")}
              sort={sort}
              onSort={onSort}
            />
            <th className="w-12 px-1 py-3">
              <span className="sr-only">Acciones</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--border-color)]">
          {isLoading ? (
            [...Array(8)].map((_, i) => (
              <tr key={i}>
                <td colSpan={7}>
                  <SkeletonRow />
                </td>
              </tr>
            ))
          ) : expenses.length === 0 ? (
            <tr>
              <td colSpan={7} className="px-4 py-4">
                <EmptyState
                  icon="list"
                  title={activeFiltersCount > 0 ? "Sin resultados" : "No hay gastos registrados"}
                  description={
                    activeFiltersCount > 0
                      ? "No hay gastos que coincidan con estos filtros"
                      : "Creá un gasto para empezar a trackear tus gastos"
                  }
                  action={
                    activeFiltersCount > 0
                      ? { label: "Limpiar filtros", onClick: onClearFilters }
                      : {
                          label: "Crear gasto",
                          onClick: onCreateExpense,
                        }
                  }
                />
              </td>
            </tr>
          ) : (
            (() => {
              const isDateSort = sort.field === "date";
              let lastDate = "";
              return sortedExpenses.map((exp) => {
                const showDateHeader = isDateSort && exp.date !== lastDate;
                if (showDateHeader) lastDate = exp.date;
                return (
                  <Fragment key={exp.id}>
                    {showDateHeader && (
                      <tr key={`date-${exp.date}`}>
                        <td
                          colSpan={7}
                          className="px-4 py-2 text-xs font-medium text-[var(--text-tertiary)] bg-[var(--color-base-alt)]"
                        >
                          {formatDateDMY(exp.date)}
                        </td>
                      </tr>
                    )}
                    <ExpenseRow
                      key={exp.id}
                      expense={exp}
                      isDateSort={isDateSort}
                      selected={selectedIds.has(exp.id)}
                      onToggleSelection={onToggleRowSelection}
                      onOpenDetail={onOpenDetail}
                      onQuickEdit={onQuickEdit}
                      onEdit={onEdit}
                      onDelete={onDelete}
                      showSuggestions={showSuggestions}
                      suggestion={suggestionsByExpenseId.get(exp.id)}
                      onApproveSuggestion={onApproveSuggestion}
                      onRejectSuggestion={onRejectSuggestion}
                    />
                  </Fragment>
                );
              });
            })()
          )}
        </tbody>
      </table>
    </div>
  );
}
