import type { ReactNode } from "react";
import { formatMoney } from "../../utils/format";
import ChartCard from "../ui/ChartCard";
import FilterChip from "../ui/FilterChip";
import Money from "../ui/Money";
import { BROKER_COLORS, typeColor } from "./investmentMeta";
import type { BrokerAggregate, UsdRate } from "./types";

interface PortfolioChartsProps {
  usdRate: UsdRate | null;
  usdRateValue: number;
  byTypeEntries: [string, number][];
  totalValue: number;
  typeFilter: string | null;
  onTypeFilterChange: (type: string | null) => void;
  toDisplayMoney: (amount: number, currency: string) => ReactNode;
  toDisplay: (amount: number, currency: string) => string;
  showInUsd: boolean;
  activeBrokerData: BrokerAggregate[];
  brokerFilter: string | null;
  onBrokerFilterChange: (broker: string | null) => void;
  portfolioValueArs: number;
  brokerData: BrokerAggregate[];
  topBroker: BrokerAggregate | null;
  topBrokerShare: number;
  usdShare: number;
}

export function PortfolioCharts({
  usdRate,
  usdRateValue,
  byTypeEntries,
  totalValue,
  typeFilter,
  onTypeFilterChange,
  toDisplayMoney,
  toDisplay,
  showInUsd,
  activeBrokerData,
  brokerFilter,
  onBrokerFilterChange,
  portfolioValueArs,
  brokerData,
  topBroker,
  topBrokerShare,
  usdShare,
}: PortfolioChartsProps) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <ChartCard
        title="Composición por tipo"
        subtitle={`Cartera consolidada · ${showInUsd ? "USD" : "ARS"}`}
        footer={
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>{byTypeEntries.length} tipos</span>
            {usdRate && <span>1 USD = {formatMoney(usdRate.rate, "ARS")}</span>}
            <span>Participación sobre el total</span>
          </div>
        }
      >
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label="Filtrar por tipo"
        >
          <span className="text-xs font-medium text-[var(--text-secondary)]">Tipos</span>
          <FilterChip
            size="sm"
            selected={typeFilter === null}
            onClick={() => onTypeFilterChange(null)}
          >
            Todos
          </FilterChip>
          {byTypeEntries.map(([type]) => (
            <FilterChip
              key={type}
              size="sm"
              selected={typeFilter === type}
              dotColor={typeColor(type)}
              onClick={() => onTypeFilterChange(typeFilter === type ? null : type)}
            >
              {type}
            </FilterChip>
          ))}
        </div>

        <ul className="mt-3 space-y-1" aria-label="Composición de la cartera por tipo">
          {byTypeEntries.map(([type, val]) => {
            const pctVal = (val / totalValue) * 100;
            const color = typeColor(type);
            const active = typeFilter === type;
            return (
              <li key={type}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onTypeFilterChange(active ? null : type)}
                  className={`block w-full rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                    active ? "bg-[var(--color-base-alt)]" : "hover:bg-[var(--color-base-alt)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">
                      {type}
                    </span>
                    <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                      {pctVal.toFixed(1)}%
                    </span>
                    <span className="hidden text-sm font-semibold tabular-nums text-[var(--text-primary)] sm:block">
                      {toDisplayMoney(val, "ARS")}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                  >
                    <span
                      className="block h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pctVal}%`,
                        backgroundColor: color,
                        opacity: active ? 1 : 0.85,
                      }}
                    />
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-[var(--text-tertiary)] sm:hidden">
                    {toDisplayMoney(val, "ARS")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </ChartCard>

      <ChartCard
        title="Por broker"
        subtitle="Participación de la cartera"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <span>{activeBrokerData.length} brokers</span>
            <span>Participación sobre el total</span>
          </div>
        }
      >
        <ul className="space-y-1" aria-label="Participación de la cartera por broker">
          {activeBrokerData.map((b, index) => {
            const value = b.arsValue + b.usdValue * usdRateValue;
            const pctVal = portfolioValueArs ? (value / portfolioValueArs) * 100 : 0;
            const color = BROKER_COLORS[index % BROKER_COLORS.length];
            const active = brokerFilter === b.broker;
            return (
              <li key={b.broker}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => onBrokerFilterChange(active ? null : b.broker)}
                  className={`block w-full rounded-lg px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
                    active ? "bg-[var(--color-base-alt)]" : "hover:bg-[var(--color-base-alt)]"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: color }}
                    />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium text-[var(--text-primary)]">
                      {b.broker}
                    </span>
                    <span className="text-xs tabular-nums text-[var(--text-secondary)]">
                      {pctVal.toFixed(1)}%
                    </span>
                    <span className="hidden text-sm font-semibold tabular-nums text-[var(--text-primary)] sm:block">
                      {toDisplay(value, "ARS")}
                    </span>
                  </span>
                  <span
                    aria-hidden="true"
                    className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]"
                  >
                    <span
                      className="block h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${pctVal}%`,
                        backgroundColor: color,
                        opacity: active ? 1 : 0.85,
                      }}
                    />
                  </span>
                  <span className="mt-1 block text-xs tabular-nums text-[var(--text-tertiary)] sm:hidden">
                    {toDisplay(value, "ARS")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        {brokerFilter
          ? (() => {
              const b = brokerData.find((x) => x.broker === brokerFilter);
              if (!b) return null;
              const arsCost = b.arsValue - b.arsPnl;
              const arsPnlPct = arsCost > 0 ? (b.arsPnl / arsCost) * 100 : 0;
              return (
                <div className="mt-3 flex flex-wrap items-center gap-4 rounded-lg bg-[var(--color-base-alt)] px-3 py-2.5">
                  <div>
                    <p className="text-xs uppercase text-[var(--text-tertiary)]">Valor ARS</p>
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      {toDisplayMoney(b.arsValue, "ARS")}
                    </p>
                  </div>
                  {b.usdValue > 0 && (
                    <div>
                      <p className="text-xs uppercase text-[var(--text-tertiary)]">Valor USD</p>
                      <p className="text-sm font-semibold text-[var(--text-primary)]">
                        <Money amount={b.usdValue} currency="USD" />
                      </p>
                    </div>
                  )}
                  <div>
                    <p className="text-xs uppercase text-[var(--text-tertiary)]">P&L</p>
                    <p
                      className={`text-sm font-semibold ${
                        b.arsPnl >= 0
                          ? "text-[var(--color-success-text)]"
                          : "text-[var(--color-danger-text)]"
                      }`}
                    >
                      {b.arsPnl >= 0 ? "+" : ""}
                      {toDisplayMoney(b.arsPnl, "ARS")} ({arsPnlPct >= 0 ? "+" : ""}
                      {arsPnlPct.toFixed(1)}%)
                    </p>
                  </div>
                </div>
              );
            })()
          : topBroker && (
              <div className="mt-3 rounded-lg bg-[var(--color-base-alt)] px-3 py-2.5 text-xs text-[var(--text-secondary)]">
                <p>
                  <strong className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {topBrokerShare.toFixed(1)}%
                  </strong>{" "}
                  de la cartera está en {topBroker.broker}.
                </p>
                <p className="mt-0.5">
                  <strong className="text-sm font-bold tabular-nums text-[var(--text-primary)]">
                    {usdShare.toFixed(1)}%
                  </strong>{" "}
                  del total está en dólares.
                </p>
              </div>
            )}
      </ChartCard>
    </div>
  );
}
