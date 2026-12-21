import { Link, useNavigate } from "react-router-dom";
import EmptyState from "../ui/EmptyState";
import SymbolicIcon from "../SymbolicIcon";
import { formatDateDMYSlash, formatMoney, toUpperCase } from "../../utils/format";
import { getCategoryIcon } from "../../utils/categoryIcon";
import type { Expense } from "../../types";
import type { QuickEditType } from "./types";

interface DashboardTransactionsSectionProps {
  month: string;
  selectedCategory: string | null;
  daysFilter: number;
  onDaysFilterChange: (days: number) => void;
  filteredExpenses: Expense[];
  onOpenQuickEdit: (expenseId: number, type: QuickEditType, rect: DOMRect) => void;
}

export default function DashboardTransactionsSection({
  month,
  selectedCategory,
  daysFilter,
  onDaysFilterChange,
  filteredExpenses,
  onOpenQuickEdit,
}: DashboardTransactionsSectionProps) {
  const navigate = useNavigate();

  return (
    <section
      className="card flex h-[440px] flex-col"
      aria-labelledby="dashboard-transactions-title"
    >
      <header className="flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-color)] px-4 py-3 lg:px-5">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2
            id="dashboard-transactions-title"
            className="text-[15px] font-semibold text-[var(--text-primary)]"
          >
            Transacciones
            {selectedCategory && (
              <span className="ml-2 text-xs font-normal text-[var(--text-secondary)]">
                ({selectedCategory})
              </span>
            )}
          </h2>
          <div className="flex items-center gap-1">
            {[3, 5, 7, 10].map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => onDaysFilterChange(days)}
                aria-pressed={daysFilter === days}
                className={`rounded px-1.5 py-0.5 text-xs transition-colors ${
                  daysFilter === days
                    ? "bg-[var(--color-primary)]/15 font-medium text-[var(--color-primary-strong)]"
                    : "text-[var(--text-tertiary)] hover:text-[var(--text-secondary)]"
                }`}
              >
                {days}d
              </button>
            ))}
          </div>
        </div>
        <Link
          to={`/expenses?month=${month}`}
          className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
        >
          Ver todos →
        </Link>
      </header>
      {filteredExpenses.length === 0 ? (
        <EmptyState
          icon="cash"
          title={
            selectedCategory ? `Sin gastos en ${selectedCategory}` : "Sin transacciones este mes"
          }
          description={
            selectedCategory
              ? "Probá seleccionando otra categoría"
              : "Tus gastos del mes aparecerán aquí"
          }
          action={{
            label: "Ver todos los gastos",
            onClick: () => navigate(`/expenses?month=${month}`),
          }}
        />
      ) : (
        <div className="min-h-0 flex-1 divide-y divide-[var(--border-color)] overflow-y-auto">
          {filteredExpenses.map((expense) => (
            <div
              key={expense.id}
              className="flex items-center justify-between px-4 py-2.5 transition-colors hover:bg-[var(--color-base-alt)] lg:px-5"
            >
              <div className="flex min-w-0 items-center gap-3">
                <span
                  className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-sm"
                  style={{
                    backgroundColor: (expense.category_color || "#3584e4") + "20",
                  }}
                >
                  {getCategoryIcon(expense.category_name) ? (
                    <SymbolicIcon name={getCategoryIcon(expense.category_name)!} size={14} />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: expense.category_color || "#3584e4" }}
                    />
                  )}
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                    {toUpperCase(expense.description)}
                  </p>
                  <p className="flex flex-wrap items-center gap-1 text-xs text-[var(--text-tertiary)]">
                    <span>{formatDateDMYSlash(expense.date)}</span>
                    <span>·</span>
                    {expense.category_name ? (
                      <button
                        type="button"
                        onClick={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          onOpenQuickEdit(expense.id, "category", rect);
                        }}
                        className="rounded transition hover:text-[var(--text-primary)] hover:underline"
                        title="Cambiar categoría"
                      >
                        {expense.category_name}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(event) => {
                          const rect = event.currentTarget.getBoundingClientRect();
                          onOpenQuickEdit(expense.id, "category", rect);
                        }}
                        className="font-medium text-[var(--color-warning,#e5a50a)] transition hover:underline"
                        title="Asignar categoría"
                      >
                        Sin categoría
                      </button>
                    )}
                    {expense.card ? (
                      <>
                        <span>·</span>
                        <span className="max-w-[90px] truncate">{expense.card}</span>
                      </>
                    ) : null}
                    {(() => {
                      const cuentaTag = expense.tags?.find((tag) => tag.group_name === "cuenta");
                      if (!cuentaTag) return null;
                      return (
                        <>
                          <span>·</span>
                          <button
                            type="button"
                            onClick={(event) => {
                              const rect = event.currentTarget.getBoundingClientRect();
                              onOpenQuickEdit(expense.id, "cuenta", rect);
                            }}
                            className="max-w-[90px] truncate rounded transition hover:text-[var(--text-primary)] hover:underline"
                            title="Cambiar cuenta"
                          >
                            {cuentaTag.name}
                          </button>
                        </>
                      );
                    })()}
                  </p>
                </div>
              </div>
              <span
                className={`ml-2 flex-shrink-0 text-sm font-semibold ${
                  expense.amount < 0
                    ? "text-[var(--color-success-text)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {formatMoney(expense.amount, expense.currency)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
