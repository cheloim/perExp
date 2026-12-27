import type { ReactNode } from "react";
import type { Investment } from "../../types";
import { PnlChip } from "./PnlChip";
import { typeColor } from "./investmentMeta";
import type { AggregatedInvestment, SortField, SortState, UsdRate } from "./types";

interface InvestmentsTableProps {
  sorted: AggregatedInvestment[];
  sort: SortState;
  sortAria: (field: SortField) => "ascending" | "descending" | "none";
  onToggleSort: (field: SortField) => void;
  showInUsd: boolean;
  usdRate: UsdRate | null;
  toDisplay: (amount: number, currency: string) => string;
  toDisplayMoney: (amount: number, currency: string) => ReactNode;
  onEdit: (investment: Investment) => void;
  onDelete: (id: number) => void;
  onView: (investment: AggregatedInvestment) => void;
  onAdd: () => void;
}

export function InvestmentsTable({
  sorted,
  sort,
  sortAria,
  onToggleSort,
  showInUsd,
  usdRate,
  toDisplay,
  toDisplayMoney,
  onEdit,
  onDelete,
  onView,
  onAdd,
}: InvestmentsTableProps) {
  const SortIcon = ({ field }: { field: SortField }) => {
    if (sort.field !== field)
      return (
        <span aria-hidden="true" className="ml-1 text-tertiary">
          ↕
        </span>
      );
    return (
      <span aria-hidden="true" className="ml-1 text-[var(--text-primary)]">
        {sort.dir === "asc" ? "↑" : "↓"}
      </span>
    );
  };

  return (
    <div className="card flex min-w-0 flex-col overflow-hidden">
      <header className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Posiciones</h2>
          <p className="mt-0.5 text-xs text-[var(--text-tertiary)]">
            {sorted.length} {sorted.length === 1 ? "posición" : "posiciones"}
          </p>
        </div>
      </header>

      <div className="overflow-y-auto">
        <table className="w-full text-sm">
          <caption className="sr-only">Posiciones de la cartera</caption>
          <thead className="sticky top-0 z-10 flex-none border-b border-[var(--border-color)] bg-[var(--color-surface)]">
            <tr>
              <th
                scope="col"
                aria-sort={sortAria("name")}
                className="px-2 py-3 text-left font-medium text-secondary sm:px-3"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("name")}
                  className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  Activo <SortIcon field="name" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortAria("type")}
                className="hidden px-2 py-3 text-left font-medium text-secondary lg:table-cell"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("type")}
                  className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  Tipo <SortIcon field="type" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortAria("broker")}
                className="hidden px-2 py-3 text-left font-medium text-secondary lg:table-cell"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("broker")}
                  className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  Broker <SortIcon field="broker" />
                </button>
              </th>
              <th
                scope="col"
                className="hidden px-2 py-3 text-right font-medium text-secondary lg:table-cell"
              >
                Precio actual
              </th>
              <th
                scope="col"
                aria-sort={sortAria("current_value")}
                className="px-1.5 py-3 text-right font-medium text-secondary sm:px-2"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("current_value")}
                  className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  Valor actual <SortIcon field="current_value" />
                </button>
              </th>
              <th
                scope="col"
                aria-sort={sortAria("pnl")}
                className="hidden px-2 py-3 text-right font-medium text-secondary sm:table-cell"
              >
                <button
                  type="button"
                  onClick={() => onToggleSort("pnl")}
                  className="font-medium hover:text-[var(--text-primary)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  P&L <SortIcon field="pnl" />
                </button>
              </th>
              <th
                scope="col"
                className="hidden w-16 px-1 py-3 text-center font-medium text-secondary lg:table-cell"
              >
                Acc.
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-color">
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-10 text-center">
                  <p className="mb-3 text-tertiary">Sin inversiones registradas</p>
                  <button
                    type="button"
                    onClick={onAdd}
                    className="rounded-lg bg-[var(--color-primary)] px-4 py-2 text-xs font-medium text-[var(--color-on-primary)] transition-all hover:brightness-110 active:scale-95"
                  >
                    Agregar tu primera inversión
                  </button>
                </td>
              </tr>
            ) : (
              sorted.map((inv, idx) => (
                <tr
                  key={inv.ticker || inv.name || idx}
                  className="transition-colors hover:bg-base-alt/30"
                >
                  <td className="cursor-pointer px-2 py-3 sm:px-3" onClick={() => onView(inv)}>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        {inv.ticker && (
                          <span className="mr-0 font-mono text-xs font-bold text-[var(--text-primary)]">
                            {inv.ticker}
                          </span>
                        )}
                        <span className="font-medium text-[var(--text-primary)]">
                          {inv.name || "—"}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[var(--text-tertiary)] lg:hidden">
                        <span>{inv.type || "—"}</span>
                        {inv.brokers.length > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{inv.brokers.join(" · ")}</span>
                          </>
                        )}
                        {inv.user_name && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{inv.user_name}</span>
                          </>
                        )}
                        {inv.current_price !== null && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="whitespace-nowrap">
                              {toDisplay(inv.current_price, inv.currency)}
                            </span>
                          </>
                        )}
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 lg:hidden">
                        <div className="sm:hidden">
                          <PnlChip
                            pnl={inv.pnl}
                            pnl_pct={inv.pnl_pct}
                            currency={inv.currency}
                            showInUsd={showInUsd}
                            usdRate={usdRate ?? undefined}
                            compact
                          />
                        </div>
                        <div className="ml-auto flex items-center gap-0.5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onEdit(inv.investments[0]);
                            }}
                            aria-label={`Editar ${inv.ticker || inv.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-primary)] hover:brightness-110"
                          >
                            ✏️
                          </button>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDelete(inv.investments[0].id);
                            }}
                            aria-label={`Eliminar ${inv.ticker || inv.name}`}
                            className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-danger-text)] hover:brightness-110"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="hidden px-2 py-3 lg:table-cell">
                    <span
                      className="inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]"
                      style={{
                        backgroundColor: `color-mix(in srgb, ${typeColor(inv.type)} 14%, transparent)`,
                      }}
                    >
                      <span
                        aria-hidden="true"
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: typeColor(inv.type) }}
                      />
                      {inv.type || "—"}
                    </span>
                  </td>
                  <td className="hidden px-2 py-3 lg:table-cell">
                    <div className="flex flex-wrap gap-1">
                      {inv.user_name && (
                        <span className="inline-block rounded bg-[var(--color-primary)]/10 px-1.5 py-0.5 text-xs text-[var(--color-primary-strong)] dark:text-[var(--text-primary)]">
                          {inv.user_name}
                        </span>
                      )}
                      {inv.brokers.map((b) => (
                        <span
                          key={b}
                          className="inline-block rounded bg-base-alt px-1.5 py-0.5 text-xs text-tertiary"
                        >
                          {b}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="hidden whitespace-nowrap px-2 py-3 text-right text-sm text-secondary lg:table-cell">
                    {inv.current_price !== null
                      ? toDisplayMoney(inv.current_price, inv.currency)
                      : "—"}
                  </td>
                  <td className="whitespace-nowrap px-1.5 py-3 text-right font-semibold text-[var(--text-primary)] sm:px-2">
                    {inv.current_value !== null ? (
                      toDisplayMoney(inv.current_value, inv.currency)
                    ) : (
                      <span className="font-normal text-tertiary">—</span>
                    )}
                  </td>
                  <td className="hidden whitespace-nowrap px-2 py-3 text-right sm:table-cell">
                    <PnlChip
                      pnl={inv.pnl}
                      pnl_pct={inv.pnl_pct}
                      currency={inv.currency}
                      showInUsd={showInUsd}
                      usdRate={usdRate ?? undefined}
                    />
                  </td>
                  <td className="hidden px-1 py-3 lg:table-cell">
                    <div className="flex items-center justify-center gap-0.5 sm:gap-1">
                      <button
                        type="button"
                        onClick={() => onEdit(inv.investments[0])}
                        aria-label={`Editar ${inv.ticker || inv.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center text-[var(--text-primary)] hover:brightness-110"
                      >
                        ✏️
                      </button>
                      <button
                        type="button"
                        onClick={() => onDelete(inv.investments[0].id)}
                        aria-label={`Eliminar ${inv.ticker || inv.name}`}
                        className="inline-flex h-8 w-8 items-center justify-center text-[var(--color-danger-text)] hover:brightness-110"
                      >
                        🗑️
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="border-t border-[var(--border-color)] px-4 py-2 text-xs text-[var(--text-tertiary)]">
        P&L no realizado · valuación actual
      </div>
    </div>
  );
}
