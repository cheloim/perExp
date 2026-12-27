import { Link, useNavigate } from "react-router-dom";
import { Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import ChartCard from "../ui/ChartCard";
import EmptyState from "../ui/EmptyState";
import Sparkline from "../ui/Sparkline";
import { formatMoney, percentCurrencyTooltipFormatter } from "../../utils/format";
import { formatMonth } from "../../utils/period";
import type { TagSummary } from "../../types";
import type { PaymentMethodsData } from "./types";

interface PaymentMethodsCardProps {
  month: string;
  tagData: TagSummary[];
  paymentMethods: PaymentMethodsData;
  showEmptyAccounts: boolean;
  onShowEmptyAccountsChange: (checked: boolean) => void;
}

export default function PaymentMethodsCard({
  month,
  tagData,
  paymentMethods,
  showEmptyAccounts,
  onShowEmptyAccountsChange,
}: PaymentMethodsCardProps) {
  const navigate = useNavigate();

  return (
    <ChartCard
      title="Medios de pago"
      subtitle={`Origen del gasto · ${formatMonth(month)}`}
      className="@container"
      actions={
        <div className="flex flex-wrap items-center justify-end gap-3">
          <label
            className="flex max-md:min-h-11 cursor-pointer select-none items-center gap-1.5 text-xs text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)]"
            title="Mostrar cuentas sin gastos este mes"
          >
            <input
              type="checkbox"
              checked={showEmptyAccounts}
              onChange={(event) => onShowEmptyAccountsChange(event.target.checked)}
              className="h-3.5 w-3.5 cursor-pointer accent-[var(--color-primary)]"
            />
            Vacías
          </label>
          <Link
            to={`/expenses?month=${month}`}
            className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Ver detalle →
          </Link>
        </div>
      }
      footer={
        paymentMethods.displayed.length > 0
          ? `${paymentMethods.displayed.length} ${
              paymentMethods.displayed.length === 1 ? "medio" : "medios"
            }`
          : undefined
      }
    >
      {tagData.length === 0 ? (
        <EmptyState
          icon="tag"
          title="Sin tags"
          description="Asigná tags a tus gastos para ver el resumen"
        />
      ) : paymentMethods.displayed.length === 0 ? (
        <EmptyState
          icon="tag"
          title="Sin gastos este mes"
          description="Los gastos por cuenta aparecerán aquí"
        />
      ) : (
        <div className="flex flex-col items-center gap-4 @[460px]:flex-row">
          <ResponsiveContainer
            width="100%"
            height={220}
            className="max-w-[220px] flex-none"
            role="img"
            aria-label="Gastos por cuenta. La tabla siguiente contiene los mismos datos."
          >
            <PieChart>
              <Pie
                data={paymentMethods.displayed.map((tag) => ({
                  name: tag.tag_name,
                  value: tag.current_amount,
                  color: tag.tag_color,
                  tag_id: tag.tag_id,
                }))}
                dataKey="value"
                nameKey="name"
                cx="50%"
                cy="50%"
                innerRadius="37%"
                outerRadius="79%"
                paddingAngle={1}
                onClick={(entry) => {
                  // v3 no longer types custom fields on the sector;
                  // the original datum is exposed as `payload`.
                  const tagId = (entry.payload as { tag_id?: number | null } | undefined)?.tag_id;
                  if (tagId != null) {
                    navigate(`/expenses?cuenta_id=${tagId}&month=${month}`);
                  } else {
                    navigate(`/expenses?sin_cuenta=1&month=${month}`);
                  }
                }}
                style={{ cursor: "pointer" }}
              >
                {paymentMethods.displayed.map((tag, index) => (
                  <Cell key={index} fill={tag.tag_color} />
                ))}
              </Pie>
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
                formatter={percentCurrencyTooltipFormatter(paymentMethods.total)}
              />
            </PieChart>
          </ResponsiveContainer>

          <table className="sr-only">
            <caption className="sr-only">Gastos por cuenta</caption>
            <thead>
              <tr>
                <th scope="col">Cuenta</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {paymentMethods.displayed.map((tag, index) => (
                <tr key={`${tag.tag_id ?? "none"}-${index}`}>
                  <td>{tag.tag_name}</td>
                  <td>{formatMoney(tag.current_amount, "ARS")}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="w-full min-w-0 flex-1 space-y-1.5 overflow-y-auto">
            {paymentMethods.displayed.map((tag, index) => {
              const isNull = tag.tag_id == null;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => {
                    if (tag.tag_id != null) {
                      navigate(`/expenses?cuenta_id=${tag.tag_id}&month=${month}`);
                    } else {
                      navigate(`/expenses?sin_cuenta=1&month=${month}`);
                    }
                  }}
                  className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-colors hover:bg-[var(--color-base-alt)] ${
                    isNull ? "opacity-60" : ""
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2.5 w-2.5 flex-shrink-0 rounded-full"
                    style={{ backgroundColor: tag.tag_color }}
                  />
                  <span className="flex-1 truncate text-xs font-medium text-[var(--text-primary)]">
                    {tag.tag_name}
                  </span>
                  <span className="whitespace-nowrap text-sm text-[var(--text-tertiary)]">
                    {tag.current_amount > 0 ? formatMoney(tag.current_amount, "ARS") : "—"}
                  </span>
                  {tag.monthly && tag.monthly.length > 1 && (
                    <Sparkline
                      data={tag.monthly.map((entry) => entry.total)}
                      width={50}
                      height={12}
                      color={tag.tag_color}
                      label={`Tendencia de ${tag.tag_name}: de ${formatMoney(
                        tag.monthly[0].total,
                      )} a ${formatMoney(tag.monthly[tag.monthly.length - 1].total, "ARS")}`}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </ChartCard>
  );
}
