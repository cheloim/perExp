import {
  Tooltip,
  ResponsiveContainer,
  Bar,
  ComposedChart,
  ReferenceLine,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import ChartCard from "../ui/ChartCard";
import EmptyState from "../ui/EmptyState";
import { formatMoney, MONTHS_ES_SHORT } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import type { EvolutionPoint } from "./types";

interface EvolutionCardProps {
  evolution: EvolutionPoint[];
  evolutionAverage: number;
  month: string;
}

export default function EvolutionCard({ evolution, evolutionAverage, month }: EvolutionCardProps) {
  return (
    <ChartCard
      title="Evolución del gasto"
      subtitle={
        evolution.length > 0
          ? `${formatMonth(evolution[0].month)} – ${formatMonth(
              evolution[evolution.length - 1].month,
            )} · ARS`
          : "Últimos meses · ARS"
      }
      legend={
        evolution.length > 0 ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--text-secondary)]">
            <span className="inline-flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]/45"
              />
              Gasto mensual
            </span>
            {evolution.some((item) => item.month === month) && (
              <span className="inline-flex items-center gap-1.5">
                <span
                  aria-hidden="true"
                  className="h-2.5 w-2.5 rounded-full bg-[var(--color-primary)]"
                />
                Mes seleccionado
              </span>
            )}
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden="true" className="h-px w-4 bg-[var(--text-tertiary)]" />
              Promedio {formatMoney(evolutionAverage, "ARS")}
            </span>
          </div>
        ) : undefined
      }
    >
      {evolution.length === 0 ? (
        <EmptyState
          icon="chart-bar"
          title="Sin evolución"
          description="Los gastos de los últimos meses aparecerán aquí"
        />
      ) : (
        <>
          <ResponsiveContainer
            width="100%"
            height={200}
            role="img"
            aria-label="Evolución del gasto mensual. La tabla siguiente contiene los mismos datos."
          >
            <ComposedChart data={evolution} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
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
              <ReferenceLine
                y={evolutionAverage}
                stroke="var(--text-tertiary)"
                strokeDasharray="4 4"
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
                formatter={(value) => [formatMoney(Number(value ?? 0), "ARS"), "Gasto"]}
                labelFormatter={(label) => formatMonth(String(label))}
              />
              <Bar dataKey="total" radius={[4, 4, 0, 0]}>
                {evolution.map((entry) => (
                  <Cell
                    key={entry.month}
                    fill="var(--color-primary)"
                    opacity={entry.month === month ? 1 : 0.45}
                  />
                ))}
              </Bar>
            </ComposedChart>
          </ResponsiveContainer>
          <table className="sr-only">
            <caption className="sr-only">Evolución del gasto mensual</caption>
            <thead>
              <tr>
                <th scope="col">Mes</th>
                <th scope="col">Gasto</th>
              </tr>
            </thead>
            <tbody>
              {evolution.map((item) => (
                <tr key={item.month}>
                  <td>{formatMonth(item.month)}</td>
                  <td>{formatMoney(item.total, "ARS")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </ChartCard>
  );
}
