import { useEffect, useId, useMemo, useState } from "react";
import type { Loan, LoanSchedule } from "../../types/loans";
import {
  baselineSeries,
  formatLoanAmount,
  formatMoneyArs,
  remainingInterest,
  roundToStep,
  simulateProjection,
  sliderStep,
} from "./loanMath";
import type { ProjectionPoint } from "./loanMath";

interface LoanProjectionProps {
  loan: Loan;
  schedule?: LoanSchedule;
}

const CHART_WIDTH = 860;
const CHART_HEIGHT = 330;
const CHART_LEFT = 64;
const CHART_RIGHT = 24;
const CHART_TOP = 24;
const CHART_BOTTOM = 44;

/**
 * Balance projection with and without a fixed monthly prepayment.
 *
 * Pure SVG: no chart dependency. The baseline uses the backend schedule when
 * it is available, so only future installments are projected. The accelerated
 * line applies the monthly extra to capital and recalculates the required
 * installment month by month (rule B), stopping when the balance reaches zero.
 */
export default function LoanProjection({ loan, schedule }: LoanProjectionProps) {
  const step = sliderStep(loan.unit) === 1 ? 10 : 10_000;
  const defaultExtra = Math.max(step, roundToStep(loan.payment * 0.35, step));
  const maxExtra = Math.max(defaultExtra * 4, roundToStep(loan.payment, step), step);
  const [extra, setExtra] = useState(defaultExtra);
  const titleId = useId().replace(/:/g, "");
  const descId = useId().replace(/:/g, "");

  useEffect(() => {
    setExtra(Math.max(step, roundToStep(loan.payment * 0.35, step)));
  }, [loan.id, loan.payment, step]);

  const futureInstallments = useMemo(
    () => schedule?.installments?.filter((installment) => installment.status === "pending") ?? [],
    [schedule],
  );
  const baseline = useMemo(
    () => baselineSeries(loan, futureInstallments),
    [loan, futureInstallments],
  );
  const accelerated = useMemo(() => simulateProjection(loan, extra), [loan, extra]);
  const baselineInterest = useMemo(() => {
    if (futureInstallments.length) {
      return futureInstallments.reduce((sum, installment) => sum + installment.interest, 0);
    }
    return remainingInterest(loan.current_balance, loan.tna, loan.remaining_installments);
  }, [futureInstallments, loan]);

  const savings = Math.max(0, baselineInterest - accelerated.totalInterest);
  const monthsSaved = Math.max(0, loan.term_total - accelerated.payoff);
  const unit = loan.unit;
  const chart = buildChart(loan, baseline, accelerated.series, accelerated.payoff);

  const clamp = (value: number) =>
    Math.max(0, Math.min(maxExtra, Number.isFinite(value) ? value : 0));

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Sin adelantos vs con adelanto mensual
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Compará cómo baja el saldo si sumás un monto fijo a capital todos los meses.
          </p>
        </div>
        <div className="w-full max-w-xs">
          <label
            htmlFor="loan-monthly-extra"
            className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]"
          >
            Adelanto mensual
          </label>
          <div className="flex items-center gap-2">
            <input
              id="loan-monthly-extra"
              type="number"
              min={0}
              max={maxExtra}
              step={step}
              inputMode="decimal"
              value={extra}
              onChange={(event) => setExtra(clamp(Number(event.target.value)))}
              className="input text-right tabular-nums"
            />
            <span className="text-xs font-semibold text-[var(--text-secondary)]">{unit}</span>
          </div>
          <input
            type="range"
            min={0}
            max={maxExtra}
            step={step}
            value={extra}
            aria-label="Ajustar adelanto mensual"
            onChange={(event) => setExtra(clamp(Number(event.target.value)))}
            className="mt-2 w-full accent-[var(--color-primary-strong)]"
          />
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--text-tertiary)]" />
          Sin adelantos
        </span>
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--color-primary-strong)]" />
          Con adelanto mensual de {formatLoanAmount(loan, extra)}
        </span>
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)]">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full"
        >
          <title id={titleId}>Evolución del saldo sin adelantos y con adelanto mensual</title>
          <desc id={descId}>
            Saldo sin adelantos hasta la cuota {loan.term_total}. Con un adelanto mensual de{" "}
            {formatLoanAmount(loan, extra)}, la cancelación total ocurre en la cuota{" "}
            {accelerated.payoff}.
          </desc>
          <text
            x={14}
            y={CHART_TOP + chart.plotHeight / 2}
            transform={`rotate(-90 14 ${CHART_TOP + chart.plotHeight / 2})`}
            textAnchor="middle"
            fontSize={10}
            fill="var(--text-tertiary)"
          >
            Saldo ({unit})
          </text>
          <text
            x={CHART_LEFT + chart.plotWidth / 2}
            y={CHART_HEIGHT - 8}
            textAnchor="middle"
            fontSize={10}
            fill="var(--text-tertiary)"
          >
            Número de cuota
          </text>

          {chart.gridLines.map((line) => (
            <g key={line.value}>
              <line
                x1={CHART_LEFT}
                y1={line.y}
                x2={CHART_LEFT + chart.plotWidth}
                y2={line.y}
                stroke="var(--border-color)"
                strokeWidth={1}
              />
              <text
                x={CHART_LEFT - 8}
                y={line.y + 3}
                textAnchor="end"
                fontSize={9}
                fill="var(--text-tertiary)"
              >
                {compactNumber(line.value)}
              </text>
            </g>
          ))}

          <path d={chart.areaPath} fill="var(--color-primary)" opacity={0.1} />
          <path
            d={chart.baselinePath}
            fill="none"
            stroke="var(--text-tertiary)"
            strokeWidth={2}
            opacity={0.7}
          />
          <path
            d={chart.acceleratedPath}
            fill="none"
            stroke="var(--color-primary-strong)"
            strokeWidth={2.5}
          />

          {chart.xTicks.map((tick) => (
            <g key={tick.month}>
              <line
                x1={tick.x}
                y1={CHART_TOP + chart.plotHeight}
                x2={tick.x}
                y2={CHART_TOP + chart.plotHeight + 4}
                stroke="var(--border-color)"
              />
              <text
                x={tick.x}
                y={CHART_TOP + chart.plotHeight + 18}
                textAnchor="middle"
                fontSize={9}
                fill="var(--text-tertiary)"
              >
                {tick.month}
              </text>
            </g>
          ))}

          <line
            x1={chart.payoffX}
            y1={CHART_TOP}
            x2={chart.payoffX}
            y2={CHART_TOP + chart.plotHeight}
            stroke="var(--color-warning)"
            strokeWidth={1.5}
            strokeDasharray="4 4"
            opacity={0.65}
          />
          <circle
            cx={chart.payoffX}
            cy={CHART_TOP + chart.plotHeight}
            r={4}
            fill="var(--color-warning)"
          />
          <text
            x={chart.payoffLabelX}
            y={CHART_TOP + 14}
            textAnchor={chart.payoffAnchor}
            fontSize={10}
            fontWeight={700}
            fill="var(--color-warning-text)"
          >
            Cancelación total · cuota {accelerated.payoff}
          </text>
        </svg>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Cuotas hasta cancelar"
          value={`${accelerated.payoff} vs ${loan.term_total}`}
          detail={monthsSaved > 0 ? `${monthsSaved} cuotas menos` : "sin diferencia"}
        />
        <StatCard
          label="Ahorro de intereses"
          value={formatLoanAmount(loan, savings)}
          detail={
            loan.unit === "UVA"
              ? `${formatMoneyArs(savings * (loan.uva_value ?? 0))} al valor BCRA`
              : "Intereses futuros"
          }
        />
        <StatCard
          label="Adelanto acumulado"
          value={formatLoanAmount(loan, accelerated.totalExtra)}
          detail={
            loan.unit === "UVA"
              ? `${formatMoneyArs(accelerated.totalExtra * (loan.uva_value ?? 0))} estimado`
              : `${accelerated.months} meses`
          }
        />
      </div>

      <p className="mt-3 text-xs text-[var(--text-tertiary)]">
        Proyección estimada con sistema francés. El adelanto se suma a la cuota y se imputa a
        capital; la cuota requerida se recalcula mes a mes. No incluye comisión.
      </p>
    </div>
  );
}

function StatCard({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="rounded-lg bg-[var(--color-base-alt)] px-3 py-2.5">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
        {label}
      </p>
      <p className="mt-1 text-sm font-bold text-[var(--text-primary)] tabular-nums">{value}</p>
      <p className="mt-0.5 text-xs text-[var(--text-secondary)]">{detail}</p>
    </div>
  );
}

function compactNumber(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1).replace(".", ",")}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}k`;
  return String(Math.round(value));
}

interface ChartGeometry {
  plotWidth: number;
  plotHeight: number;
  gridLines: { value: number; y: number }[];
  xTicks: { month: number; x: number }[];
  baselinePath: string;
  acceleratedPath: string;
  areaPath: string;
  payoffX: number;
  payoffLabelX: number;
  payoffAnchor: "start" | "end";
}

function buildChart(
  loan: Loan,
  baseline: ProjectionPoint[],
  accelerated: ProjectionPoint[],
  payoff: number,
): ChartGeometry {
  const plotWidth = CHART_WIDTH - CHART_LEFT - CHART_RIGHT;
  const plotHeight = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;
  const xMin = loan.paid_installments;
  const xMax = Math.max(loan.term_total, loan.paid_installments + 1);
  const yMax = Math.max(1, loan.current_balance);
  const x = (month: number) => CHART_LEFT + ((month - xMin) / Math.max(1, xMax - xMin)) * plotWidth;
  const y = (balance: number) =>
    CHART_TOP + (1 - Math.max(0, Math.min(balance, yMax)) / yMax) * plotHeight;
  const path = (points: ProjectionPoint[]) =>
    points
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${x(point.month).toFixed(1)},${y(point.balance).toFixed(1)}`,
      )
      .join(" ");

  const baselineUntilPayoff = baseline.filter(
    (point) => point.month >= loan.paid_installments && point.month <= payoff,
  );
  const areaPoints = [
    ...accelerated.map((point) => `${x(point.month).toFixed(1)},${y(point.balance).toFixed(1)}`),
    ...baselineUntilPayoff
      .slice()
      .reverse()
      .map((point) => `${x(point.month).toFixed(1)},${y(point.balance).toFixed(1)}`),
  ];
  const areaPath = areaPoints.length > 1 ? `M${areaPoints.join(" L")} Z` : "";

  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const value = (yMax / 4) * index;
    return { value, y: y(value) };
  });

  const xStep = xMax - xMin > 120 ? 24 : 12;
  const ticks: number[] = [];
  for (let month = Math.ceil(xMin / xStep) * xStep; month < xMax; month += xStep) {
    ticks.push(month);
  }
  if (!ticks.includes(xMin)) ticks.unshift(xMin);
  if (!ticks.includes(xMax)) ticks.push(xMax);

  const payoffX = x(payoff);
  const payoffAnchor = payoffX > CHART_LEFT + plotWidth * 0.68 ? "end" : "start";

  return {
    plotWidth,
    plotHeight,
    gridLines,
    xTicks: ticks.map((month) => ({ month, x: x(month) })),
    baselinePath: path(baseline),
    acceleratedPath: path(accelerated),
    areaPath,
    payoffX,
    payoffLabelX: payoffX + (payoffAnchor === "end" ? -8 : 8),
    payoffAnchor,
  };
}
