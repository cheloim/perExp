import SummaryBar from "../ui/SummaryBar";
import { formatMoney } from "../../utils/format";

interface PortfolioSummaryBarProps {
  totalArsValue: number;
  totalUsdValue: number;
  totalArsPnl: number;
  totalUsdPnl: number;
  arsPnlPct: number;
  usdPnlPct: number;
  arsPositionCount: number;
  usdPositionCount: number;
}

export function PortfolioSummaryBar({
  totalArsValue,
  totalUsdValue,
  totalArsPnl,
  totalUsdPnl,
  arsPnlPct,
  usdPnlPct,
  arsPositionCount,
  usdPositionCount,
}: PortfolioSummaryBarProps) {
  return (
    <SummaryBar
      ariaLabel="Resumen de la cartera"
      items={[
        {
          label: "Valor ARS",
          value: formatMoney(totalArsValue, "ARS"),
          meta: `${arsPositionCount} ${arsPositionCount === 1 ? "posición" : "posiciones"}`,
        },
        {
          label: "Valor USD",
          value: formatMoney(totalUsdValue, "USD"),
          meta: `${usdPositionCount} ${usdPositionCount === 1 ? "posición" : "posiciones"}`,
        },
        {
          label: "P&L ARS",
          value: `${totalArsPnl >= 0 ? "+" : ""}${formatMoney(totalArsPnl, "ARS")}`,
          meta: `${arsPnlPct >= 0 ? "+" : ""}${arsPnlPct.toFixed(1)}%`,
          tone: totalArsPnl >= 0 ? "success" : "danger",
        },
        {
          label: "P&L USD",
          value: `${totalUsdPnl >= 0 ? "+" : ""}${formatMoney(totalUsdPnl, "USD")}`,
          meta: `${usdPnlPct >= 0 ? "+" : ""}${usdPnlPct.toFixed(1)}%`,
          tone: totalUsdPnl >= 0 ? "success" : "danger",
        },
      ]}
    />
  );
}
