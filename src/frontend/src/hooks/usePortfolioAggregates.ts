import type { Investment } from "../types";
import type { BrokerAggregate, UsdRate } from "../components/investments/types";

export function usePortfolioAggregates({
  investments,
  brokerFilter,
  usdRate,
}: {
  investments: Investment[];
  brokerFilter: string | null;
  usdRate: UsdRate | null;
}) {
  // ── Full portfolio aggregates (unfiltered) for TOTAL ─────────────────────────
  const allArsHoldings = investments.filter((i) => i.currency === "ARS");
  const allUsdHoldings = investments.filter((i) => i.currency === "USD");
  const totalArsValue = allArsHoldings.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
  const totalUsdValue = allUsdHoldings.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
  const totalArsCost = allArsHoldings.reduce((s, i) => s + i.cost_basis, 0);
  const totalUsdCost = allUsdHoldings.reduce((s, i) => s + i.cost_basis, 0);
  const totalArsPnl = totalArsValue - totalArsCost;
  const totalUsdPnl = totalUsdValue - totalUsdCost;
  const usdRateValue = usdRate?.rate ?? 0;

  // Allocation by type — uses broker-filtered only, ignores typeFilter so the chart stays stable
  const visibleForChart = investments.filter((i) => !brokerFilter || i.broker === brokerFilter);
  const byType: Record<string, number> = {};
  for (const inv of visibleForChart) {
    const v = (inv.current_value ?? inv.cost_basis) * (inv.currency === "USD" ? usdRateValue : 1);
    byType[inv.type || "Otro"] = (byType[inv.type || "Otro"] ?? 0) + v;
  }
  const totalValue = Object.values(byType).reduce((s, v) => s + v, 0);
  const byTypeEntries = Object.entries(byType).sort((a, b) => b[1] - a[1]);

  const brokers = [...new Set(investments.map((i) => i.broker).filter(Boolean))];

  // ── Per-broker aggregates ────────────────────────────────────────────────────
  const allBrokers = [
    "InvertirOnline",
    "Portfolio Personal",
    ...brokers.filter((b) => b !== "InvertirOnline" && b !== "Portfolio Personal"),
  ];
  const brokerData: BrokerAggregate[] = allBrokers
    .map((broker) => {
      const bInv = investments.filter((i) => i.broker === broker);
      const bArs = bInv.filter((i) => i.currency === "ARS");
      const bUsd = bInv.filter((i) => i.currency === "USD");
      const bArsValue = bArs.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
      const bUsdValue = bUsd.reduce((s, i) => s + (i.current_value ?? i.cost_basis), 0);
      const bArsCost = bArs.reduce((s, i) => s + i.cost_basis, 0);
      const bUsdCost = bUsd.reduce((s, i) => s + i.cost_basis, 0);
      const bArsPnl = bArsValue - bArsCost;
      const bUsdPnl = bUsdValue - bUsdCost;
      return {
        broker,
        arsValue: bArsValue,
        usdValue: bUsdValue,
        arsPnl: bArsPnl,
        usdPnl: bUsdPnl,
        count: bInv.length,
      };
    })
    .filter(
      (b) => b.count > 0 || b.broker === "InvertirOnline" || b.broker === "Portfolio Personal",
    );

  // Summary + chart values are derived from the aggregates above; no new data.
  const activeBrokerData = brokerData.filter((b) => b.count > 0);
  const portfolioPositionCount = new Set(
    investments.map((i) => i.ticker || i.name || `__${i.id}__`),
  ).size;
  const arsPositionCount = allArsHoldings.length;
  const usdPositionCount = allUsdHoldings.length;
  const arsPnlPct = totalArsCost ? (totalArsPnl / totalArsCost) * 100 : 0;
  const usdPnlPct = totalUsdCost ? (totalUsdPnl / totalUsdCost) * 100 : 0;
  // Shares use a single valuation currency. The summary itself never adds
  // ARS and USD nominal amounts; it shows both buckets separately.
  const portfolioValueArs = totalArsValue + totalUsdValue * usdRateValue;
  const usdShare = portfolioValueArs
    ? ((totalUsdValue * usdRateValue) / portfolioValueArs) * 100
    : 0;
  const topBroker = activeBrokerData.reduce<BrokerAggregate | null>((best, broker) => {
    if (!best) return broker;
    return broker.arsValue + broker.usdValue * usdRateValue >
      best.arsValue + best.usdValue * usdRateValue
      ? broker
      : best;
  }, null);
  const topBrokerShare =
    topBroker && portfolioValueArs
      ? ((topBroker.arsValue + topBroker.usdValue * usdRateValue) / portfolioValueArs) * 100
      : 0;

  return {
    totalArsValue,
    totalUsdValue,
    totalArsPnl,
    totalUsdPnl,
    usdRateValue,
    byTypeEntries,
    totalValue,
    brokers,
    brokerData,
    activeBrokerData,
    portfolioPositionCount,
    arsPositionCount,
    usdPositionCount,
    arsPnlPct,
    usdPnlPct,
    portfolioValueArs,
    usdShare,
    topBroker,
    topBrokerShare,
  };
}
