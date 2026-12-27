import SummaryBar from "../ui/SummaryBar";
import type { SummaryItem } from "../ui/SummaryBar";
import { formatMoney, formatMoneyTotals } from "../../utils/format";
import type { CurrencySummary, DashboardSummary } from "../../types";
import type { MonthlyLoadEntry, PasivosData } from "./types";

interface DashboardSummaryBarProps {
  month: string;
  dashData: DashboardSummary | undefined;
  pasivosData: PasivosData | undefined;
  currentMonthLoad: MonthlyLoadEntry | undefined;
  cuotasComprometidas: number;
  cuotasUsd: number;
  displaySpending: number;
  displayCurrency: string;
  spendingArs: CurrencySummary | undefined;
  spendingUsd: CurrencySummary | undefined;
  useMtd: boolean;
  momVariation: number;
  cuotasHref: string;
}

export default function DashboardSummaryBar({
  month,
  dashData,
  pasivosData,
  currentMonthLoad,
  cuotasComprometidas,
  cuotasUsd,
  displaySpending,
  displayCurrency,
  spendingArs,
  spendingUsd,
  useMtd,
  momVariation,
  cuotasHref,
}: DashboardSummaryBarProps) {
  const summaryItems: SummaryItem[] = [
    {
      label: "Total gastado",
      value: formatMoney(displaySpending, displayCurrency),
      meta: (
        <>
          {dashData?.total_expenses ?? 0} transacciones
          {spendingArs && spendingUsd ? ` · ${formatMoney(spendingUsd.total, "USD")}` : ""}
        </>
      ),
      href: `/expenses?month=${month}`,
    },
    {
      label: "Deuda tarjetas",
      value: formatMoneyTotals(pasivosData?.pasivos ?? []),
      meta: `${pasivosData?.count ?? 0} cuotas pendientes`,
      href: `/expenses?card_type=credito&month=${month}`,
      tone: "danger",
    },
    {
      label: "Cuotas este mes",
      value: formatMoney(cuotasComprometidas, "ARS"),
      meta: `${currentMonthLoad?.count ?? 0} cuotas${
        cuotasUsd > 0 ? ` · incl. ${formatMoney(cuotasUsd, "USD")}` : ""
      }`,
      href: cuotasHref,
    },
    {
      label: useMtd ? "vs mismo día mes ant." : "vs mes anterior",
      value: `${momVariation > 0 ? "↑" : momVariation < 0 ? "↓" : "→"} ${Math.abs(
        momVariation,
      ).toLocaleString("es-AR", {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      })}%`,
      meta: `${
        momVariation > 0 ? "Gastaste más" : momVariation < 0 ? "Gastaste menos" : "Sin cambio"
      }${useMtd && dashData?.mtd_cutoff_day != null ? ` · al día ${dashData.mtd_cutoff_day}` : ""}`,
      tone: momVariation > 0 ? "danger" : momVariation < 0 ? "success" : "default",
    },
  ];

  return <SummaryBar ariaLabel="Resumen del mes" items={summaryItems} />;
}
