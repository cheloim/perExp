import { useEffect, useState } from "react";
import { formatMoney } from "../../utils/format";
import FilterChip from "../ui/FilterChip";
import type { BrokerAggregate, CashBalances } from "./types";

interface InvestmentsFiltersProps {
  brokerData: BrokerAggregate[];
  brokerFilter: string | null;
  onBrokerFilterChange: (broker: string | null) => void;
  onNewInvestment: () => void;
  onOpenCredentials: () => void;
  onSyncBroker: (broker: string) => void;
  onSyncAll: () => void;
  syncDisabled: boolean;
  cashBalances: CashBalances | undefined;
  persons: string[];
  personFilter: string | null;
  onPersonFilterChange: (person: string | null) => void;
}

export function InvestmentsFilters({
  brokerData,
  brokerFilter,
  onBrokerFilterChange,
  onNewInvestment,
  onOpenCredentials,
  onSyncBroker,
  onSyncAll,
  syncDisabled,
  cashBalances,
  persons,
  personFilter,
  onPersonFilterChange,
}: InvestmentsFiltersProps) {
  const [brokerDropdownOpen, setBrokerDropdownOpen] = useState<string | null>(null);

  // Close broker dropdown when clicking outside
  useEffect(() => {
    if (!brokerDropdownOpen) return;
    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-broker-dropdown]")) {
        setBrokerDropdownOpen(null);
      }
    };
    document.addEventListener("click", handleClick);
    return () => document.removeEventListener("click", handleClick);
  }, [brokerDropdownOpen]);

  return (
    <div className="flex flex-col gap-2">
      <div
        className="flex flex-wrap items-center gap-2"
        role="group"
        aria-label="Filtrar por broker"
      >
        <span className="text-xs font-medium text-[var(--text-secondary)]">Brokers</span>
        <FilterChip
          size="sm"
          selected={brokerFilter === null}
          onClick={() => {
            onBrokerFilterChange(null);
            setBrokerDropdownOpen(null);
          }}
        >
          Todos
        </FilterChip>
        {brokerData.map((b) => {
          const isSelected = brokerFilter === b.broker;
          const isOpen = brokerDropdownOpen === b.broker;
          return (
            <div key={b.broker} className="relative" data-broker-dropdown>
              <div
                className={`flex items-center rounded-full text-sm font-medium transition-all ${
                  isSelected
                    ? "bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                    : "bg-[var(--color-base-alt)] text-[var(--text-secondary)] hover:bg-[var(--color-base)]"
                }`}
              >
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => onBrokerFilterChange(isSelected ? null : b.broker)}
                  className="flex min-h-9 items-center gap-1.5 rounded-l-full py-1.5 pl-3 pr-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  <span aria-hidden="true">{isSelected ? "●" : "○"}</span>
                  <span>{b.broker}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Opciones de ${b.broker}`}
                  aria-expanded={isOpen}
                  onClick={() => setBrokerDropdownOpen(isOpen ? null : b.broker)}
                  className="min-h-9 rounded-r-full py-1.5 pl-0.5 pr-3 text-xs hover:opacity-70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]"
                >
                  ▼
                </button>
              </div>
              {/* Dropdown */}
              {isOpen && (
                <div className="absolute left-0 top-full z-20 mt-1 w-48 max-w-[calc(100vw-2rem)] rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)] py-1 shadow-lg">
                  <button
                    onClick={() => {
                      setBrokerDropdownOpen(null);
                      onNewInvestment();
                    }}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                  >
                    <span className="text-[var(--text-tertiary)]">+</span> Agregar inversión
                  </button>
                  {(b.broker === "InvertirOnline" || b.broker === "Portfolio Personal") && (
                    <button
                      onClick={() => {
                        setBrokerDropdownOpen(null);
                        onOpenCredentials();
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                    >
                      <span className="text-[var(--text-tertiary)]">⚙</span> Configurar
                    </button>
                  )}
                  <button
                    onClick={() => {
                      setBrokerDropdownOpen(null);
                      if (b.broker === "InvertirOnline" || b.broker === "Portfolio Personal") {
                        onSyncBroker(b.broker);
                      } else {
                        onSyncAll();
                      }
                    }}
                    disabled={syncDisabled}
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--color-base-alt)] disabled:opacity-50"
                  >
                    <span className="text-[var(--text-tertiary)]">↻</span> Sincronizar
                  </button>
                  <div className="my-1 border-t border-[var(--border-color)]" />
                  <div className="px-3 py-2 text-xs text-[var(--text-tertiary)]">
                    <p className="mb-1 font-medium text-[var(--text-secondary)]">
                      Saldo disponible
                    </p>
                    {cashBalances?.iol.configured && b.broker === "InvertirOnline" && (
                      <p>
                        ARS:{" "}
                        {cashBalances.iol.ars !== null
                          ? formatMoney(cashBalances.iol.ars, "ARS")
                          : "—"}{" "}
                        | USD:{" "}
                        {cashBalances.iol.usd !== null
                          ? formatMoney(cashBalances.iol.usd, "USD")
                          : "—"}
                      </p>
                    )}
                    {cashBalances?.ppi.configured && b.broker === "Portfolio Personal" && (
                      <p>
                        ARS:{" "}
                        {cashBalances.ppi.ars !== null
                          ? formatMoney(cashBalances.ppi.ars, "ARS")
                          : "—"}{" "}
                        | USD:{" "}
                        {cashBalances.ppi.usd !== null
                          ? formatMoney(cashBalances.ppi.usd, "USD")
                          : "—"}
                      </p>
                    )}
                    {b.broker !== "InvertirOnline" && b.broker !== "Portfolio Personal" && (
                      <p className="text-[var(--text-tertiary)]">No disponible</p>
                    )}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {persons.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar por persona"
        >
          <span className="text-xs font-medium text-[var(--text-secondary)]">Persona</span>
          {persons.map((p) => (
            <FilterChip
              key={p}
              size="sm"
              selected={personFilter === p}
              onClick={() => onPersonFilterChange(personFilter === p ? null : p)}
            >
              {p}
            </FilterChip>
          ))}
        </div>
      )}
    </div>
  );
}
