import { useEffect, useMemo, useState } from "react";
import { lookupSymbols } from "../api/client";
import type { Investment } from "../types";
import type { AggregatedInvestment, SortField, SortState } from "../components/investments/types";

interface YahooPrice {
  price: number;
  currency: string;
}

export function useInvestmentsFilters(investments: Investment[]) {
  const [brokerFilter, setBrokerFilter] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<string | null>(null);
  const [personFilter, setPersonFilter] = useState<string | null>(null);
  const [sort, setSort] = useState<SortState>({
    field: "current_value",
    dir: "desc",
  });
  const [yahooPrices, setYahooPrices] = useState<Record<string, YahooPrice>>({});

  // ── Filter by broker (useMemo to avoid initialization order issues) ────────────
  const brokerFiltered = useMemo(
    () => investments.filter((i) => !brokerFilter || i.broker === brokerFilter),
    [investments, brokerFilter],
  );

  const persons = [
    ...new Set(investments.map((i) => i.user_name).filter(Boolean)),
  ].sort() as string[];

  // Fetch Yahoo prices for tickers with multiple brokers
  useEffect(() => {
    if (!investments || investments.length === 0) return;
    const tickers = [...new Set(brokerFiltered.map((i) => i.ticker).filter(Boolean))] as string[];
    if (tickers.length === 0) return;

    lookupSymbols(tickers).then((prices) => {
      if (prices) {
        const simplified = Object.fromEntries(
          Object.entries(prices)
            .filter(([, v]) => v.price !== null)
            .map(([k, v]) => [k, { price: v.price as number, currency: v.currency }]),
        );
        setYahooPrices((prev) => ({ ...prev, ...simplified }));
      }
    });
  }, [brokerFiltered]);

  const { sorted } = useMemo(() => {
    const tickerMap = new Map<string, AggregatedInvestment>();

    for (const inv of brokerFiltered) {
      const key = inv.ticker || inv.name || `__${inv.id}__`;
      const existing = tickerMap.get(key);
      if (existing) {
        const newQty = existing.quantity + inv.quantity;
        const newAvgCost =
          newQty > 0
            ? ((existing.avg_cost ?? 0) * existing.quantity + (inv.avg_cost ?? 0) * inv.quantity) /
              newQty
            : existing.avg_cost;
        const newCostBasis = (existing.cost_basis ?? 0) + (inv.cost_basis ?? 0);
        const currVal = inv.current_value ?? inv.cost_basis ?? 0;
        const existVal = existing.current_value ?? existing.cost_basis ?? 0;
        const newValue = existVal + currVal;
        const newPnl = newValue - newCostBasis;
        const newPnlPct = newCostBasis ? (newPnl / newCostBasis) * 100 : 0;
        const newPrice =
          inv.current_price &&
          (!existing.current_price ||
            (inv.updated_at && existing.updated_at && inv.updated_at > existing.updated_at))
            ? inv.current_price
            : existing.current_price;
        const newBrokers = existing.brokers.includes(inv.broker)
          ? existing.brokers
          : [...existing.brokers, inv.broker];

        tickerMap.set(key, {
          ...existing,
          quantity: newQty,
          avg_cost: newAvgCost,
          cost_basis: newCostBasis,
          current_value: newValue,
          pnl: newPnl,
          pnl_pct: newPnlPct,
          current_price: newPrice,
          brokers: newBrokers,
          investments: [...existing.investments, inv],
        });
      } else {
        tickerMap.set(key, {
          ...inv,
          brokers: [inv.broker],
          investments: [inv],
        });
      }
    }

    const agg = Array.from(tickerMap.values());

    const vis = agg
      .filter((i) => !typeFilter || (i.type || "Otro") === typeFilter)
      .filter((i) => !personFilter || i.user_name === personFilter)
      .map((inv) => {
        if (inv.ticker && yahooPrices[inv.ticker]?.price) {
          const yf = yahooPrices[inv.ticker];
          const newCurrentValue = inv.quantity * yf.price;
          const newPnl = newCurrentValue - inv.cost_basis;
          const newPnlPct = inv.cost_basis ? (newPnl / inv.cost_basis) * 100 : 0;
          return {
            ...inv,
            current_price: yf.price,
            current_value: newCurrentValue,
            pnl: newPnl,
            pnl_pct: newPnlPct,
          };
        }
        return inv;
      });

    const srt = [...vis].sort((a, b) => {
      const av = a[sort.field as keyof Investment] ?? 0;
      const bv = b[sort.field as keyof Investment] ?? 0;
      if (typeof av === "string")
        return sort.dir === "asc"
          ? av.localeCompare(bv as string)
          : (bv as string).localeCompare(av);
      return sort.dir === "asc" ? (av as number) - (bv as number) : (bv as number) - (av as number);
    });

    return { aggregated: agg, visible: vis, sorted: srt };
  }, [brokerFiltered, typeFilter, personFilter, yahooPrices, sort]);

  const toggleSort = (field: SortField) =>
    setSort((prev) =>
      prev.field === field
        ? { field, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { field, dir: "desc" },
    );

  const sortAria = (field: SortField): "ascending" | "descending" | "none" =>
    sort.field === field ? (sort.dir === "asc" ? "ascending" : "descending") : "none";

  return {
    brokerFilter,
    setBrokerFilter,
    typeFilter,
    setTypeFilter,
    personFilter,
    setPersonFilter,
    sort,
    sorted,
    persons,
    toggleSort,
    sortAria,
  };
}
