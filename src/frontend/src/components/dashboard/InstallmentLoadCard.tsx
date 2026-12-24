import { Tooltip, ResponsiveContainer, Bar, ComposedChart, XAxis, YAxis, Cell } from "recharts";
import ChartCard from "../ui/ChartCard";
import EmptyState from "../ui/EmptyState";
import { formatMoney, MONTHS_ES_SHORT } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import type { MonthlyLoadEntry } from "./types";

interface InstallmentLoadCardProps {
  monthlyLoad: MonthlyLoadEntry[];
  currentMonthLoad: MonthlyLoadEntry | undefined;
}

export default function InstallmentLoadCard({
  monthlyLoad,
  currentMonthLoad,
}: InstallmentLoadCardProps) {
  return (
    <ChartCard
      title="Carga de cuotas"
      subtitle="Próximos meses · ARS"
      legend={
        monthlyLoad.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--text-tertiary)]/40"
              />
              Pasados
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]"
              />
              Mes actual
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]/55"
              />
              Próximos
            </span>
          </div>
        ) : undefined
      }
      footer={
        currentMonthLoad ? (
          <span>Cuotas de tarjetas por mes de vencimiento.</span>
        ) : (
          <span>Sin cuotas comprometidas en el período.</span>
        )
      }
    >
      {monthlyLoad.length === 0 ? (
        <EmptyState
          icon="folder"
          title="Sin cuotas"
          description="Las cuotas comprometidas aparecerán aquí"
        />
      ) : (
        <>
          <ResponsiveContainer
            width="100%"
            height={180}
            role="img"
            aria-label="Carga de cuotas mensual. La tabla siguiente contiene los mismos datos."
          >
            <ComposedChart data={monthlyLoad} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <XAxis
                dataKey="month"
                tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                axisLine={false}
                tickLine={false}
                tickFormatter={(value) => {
                  const [, monthNumber] = String(value).split("-");
                  return MONTHS_ES_SHORT[parseInt(monthNumber) - 1] || String(value);
                }}
              />
              <YAxis
                tickFormatter={(value) =>
                  new Intl.NumberFormat("es-AR", { notation: "compact" }).format(Number(value))
                }
                tick={{ fontSize: 12, fill: "var(--chart-text)" }}
                axisLine={false}
                tickLine={false}
                width={46}
              />
              <Tooltip
                contentStyle={{
                  backgroundColor: "var(--chart-tooltip-bg)",
                  borderColor: "var(--chart-tooltip-border)",
                  color: "var(--chart-tooltip-text)",
                  borderRadius: 10,
                  fontSize: 12,
                  padding: "8px 12px",
                  boxShadow: "var(--shadow-md)",
                }}
                formatter={(value) => [formatMoney(Number(value ?? 0), "ARS"), "Cuotas"]}
                labelFormatter={(label) => formatMonth(String(label))}
              />
              <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                {monthlyLoad.map((entry) => (
                  <Cell
                    key={entry.month}
                    fill={entry.is_past ? "var(--text-tertiary)" : "var(--color-primary)"}
                    opacity={entry.is_past ? 0.4 : entry.is_current ? 1 : 0.55}
                  />
                ))}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
          <table className="sr-only">
            <caption className="sr-only">Carga de cuotas mensual</caption>
            <thead>
              <tr>
                <th scope="col">Mes</th>
                <th scope="col">Cuotas</th>
              </tr>
            </thead>
            <tbody>
              {monthlyLoad.map((entry) => (
                <tr key={entry.month}>
                  <td>{formatMonth(entry.month)}</td>
                  <td>{formatMoney(entry.total, "ARS")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </ChartCard>
  );
}
