import { useEffect, useId, useState } from "react";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  Loan,
  LoanProjection as LoanProjectionData,
  LoanProjectionPoint,
} from "../../types/loans";
import { getLoanProjection, loanErrorMessage } from "../../api/loans";
import {
  formatDateNumeric,
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  localTodayISO,
} from "./loanMath";

interface LoanProjectionProps {
  loan: Loan;
}

const CHART_WIDTH = 860;
const CHART_HEIGHT = 330;
const CHART_LEFT = 64;
const CHART_RIGHT = 24;
const CHART_TOP = 24;
const CHART_BOTTOM = 44;

/**
 * Contractual vs real/planned balance.
 *
 * The contractual line comes from the snapshot captured at the loan load date.
 * The solid real line replays registered payments and advances; the dashed
 * plan line adds a separate extra capital advance at every future due date.
 * The query never persists the plan.
 */
export default function LoanProjection({ loan }: LoanProjectionProps) {
  const [draftExtra, setDraftExtra] = useState(0);
  const [appliedExtra, setAppliedExtra] = useState(0);
  const titleId = useId().replace(/:/g, "");
  const descId = useId().replace(/:/g, "");

  useEffect(() => {
    setDraftExtra(0);
    setAppliedExtra(0);
  }, [loan.id]);

  const projectionQuery = useQuery({
    queryKey: ["loan-projection", loan.id, appliedExtra],
    queryFn: () => getLoanProjection(loan.id, appliedExtra),
  });
  const projection = projectionQuery.data;

  const applyPlan = () => {
    setAppliedExtra(Math.max(0, draftExtra));
  };
  const clearPlan = () => {
    setDraftExtra(0);
    setAppliedExtra(0);
  };

  if (projectionQuery.isLoading && !projection) {
    return (
      <ProjectionShell>
        <p className="text-sm text-[var(--text-secondary)]">Cargando la proyección…</p>
      </ProjectionShell>
    );
  }

  if (projectionQuery.isError && !projection) {
    return (
      <ProjectionShell>
        <p role="alert" className="text-sm text-[var(--color-danger-text)]">
          {loanErrorMessage(projectionQuery.error, "No pudimos calcular la proyección.")}
        </p>
        <button
          type="button"
          onClick={() => void projectionQuery.refetch()}
          className="gnome-btn-secondary mt-3 text-sm"
        >
          Reintentar
        </button>
      </ProjectionShell>
    );
  }

  if (!projection) {
    return (
      <ProjectionShell>
        <p className="text-sm text-[var(--text-secondary)]">
          No hay una proyección disponible para este crédito.
        </p>
      </ProjectionShell>
    );
  }

  const chart = buildChart(projection);
  const installmentsSaved = Math.max(
    0,
    projection.contractual.remaining_installments - projection.actual.remaining_installments,
  );
  const interestSaved = Math.max(
    0,
    projection.contractual.remaining_interest - projection.actual.remaining_interest,
  );
  const isUva = loan.unit === "UVA";
  const planActive = appliedExtra > 0;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Contractual vs. real</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            La línea contractual es el plan original desde la fecha de carga (
            {formatDateNumeric(projection.snapshot.as_of)}). La línea real usa tus pagos y
            adelantos; el plan mensual suma un adelanto extra desde la próxima cuota, sin modificar
            el crédito.
          </p>
        </div>

        <div className="w-full max-w-md space-y-3 rounded-xl border border-[var(--border-color)] p-3">
          <div>
            <label
              htmlFor="loan-projection-extra"
              className="mb-1 block text-sm font-medium text-[var(--text-primary)]"
            >
              Adelanto mensual extra ({loan.unit})
            </label>
            <div className="flex items-center gap-2">
              <input
                id="loan-projection-extra"
                type="number"
                min={0}
                step={isUva ? 1 : 10_000}
                inputMode="decimal"
                value={draftExtra || ""}
                placeholder="0"
                onChange={(event) => setDraftExtra(Math.max(0, Number(event.target.value) || 0))}
                className="input text-right tabular-nums"
              />
              <button
                type="button"
                onClick={() => setDraftExtra(Math.round(loan.payment * 100) / 100)}
                className="shrink-0 text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
              >
                Igual a la cuota
              </button>
            </div>
            <p className="mt-1 text-xs text-[var(--text-tertiary)]">
              Se aplica después de cada cuota y se imputa a capital. Es una simulación: no registra
              adelantos.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-[var(--text-secondary)]">
              {planActive
                ? `Plan: ${formatLoanAmount(loan, appliedExtra)} extra por cuota.`
                : "Sin adelanto mensual: la línea real sigue el cronograma actual."}
            </p>
            <div className="flex items-center gap-2">
              {planActive && (
                <button
                  type="button"
                  onClick={clearPlan}
                  className="text-xs font-medium text-[var(--text-secondary)] hover:underline"
                >
                  Quitar plan
                </button>
              )}
              <button
                type="button"
                onClick={applyPlan}
                disabled={draftExtra === appliedExtra}
                className="gnome-btn-primary-strong text-sm disabled:opacity-50"
              >
                Aplicar plan
              </button>
            </div>
          </div>
        </div>
      </div>

      {projection.snapshot.confidence === "fallback" && (
        <div
          role="status"
          className="mb-3 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          {projection.snapshot.warning ??
            "La línea contractual arranca en la fecha de migración porque no pudimos reconstruir el historial anterior."}
        </div>
      )}
      {projection.actual.warning && (
        <div
          role="status"
          className="mb-3 rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-xs text-[var(--text-secondary)]"
        >
          {projection.actual.warning}
        </div>
      )}

      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
        <LegendLine className="bg-[var(--text-tertiary)]" label="Contractual" />
        <LegendLine className="bg-[var(--color-primary-strong)]" label="Real" />
        {projection.actual.plan.length > 1 && (
          <LegendLine
            className="bg-[var(--color-primary-strong)]"
            label={planActive ? "Plan mensual" : "Proyección"}
            dashed
          />
        )}
        {projection.snapshot.confidence === "reconstructed" && (
          <span className="text-[var(--text-tertiary)]">
            Contractual reconstruido desde la carga
          </span>
        )}
        {projection.snapshot.confidence === "exact" && (
          <span className="text-[var(--text-tertiary)]">Contractual guardado al cargar</span>
        )}
      </div>

      <div className="overflow-hidden rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)]">
        <svg
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          role="img"
          aria-labelledby={`${titleId} ${descId}`}
          className="h-auto w-full"
        >
          <title id={titleId}>Evolución del saldo del crédito</title>
          <desc id={descId}>
            Línea contractual desde {formatDateNumeric(projection.snapshot.as_of)} hasta{" "}
            {projection.contractual.end_date
              ? formatDateNumeric(projection.contractual.end_date)
              : "sin fecha"}
            . Línea real y plan hasta{" "}
            {projection.actual.end_date
              ? formatDateNumeric(projection.actual.end_date)
              : "sin fecha"}
            .
            {planActive
              ? ` Plan con ${formatLoanAmount(loan, appliedExtra)} extra por cuota.`
              : " Sin adelanto mensual."}
          </desc>

          <text
            x={14}
            y={CHART_TOP + chart.plotHeight / 2}
            transform={`rotate(-90 14 ${CHART_TOP + chart.plotHeight / 2})`}
            textAnchor="middle"
            fontSize={10}
            fill="var(--text-tertiary)"
          >
            Saldo ({loan.unit})
          </text>
          <text
            x={CHART_LEFT + chart.plotWidth / 2}
            y={CHART_HEIGHT - 8}
            textAnchor="middle"
            fontSize={10}
            fill="var(--text-tertiary)"
          >
            Fecha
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

          {chart.todayX != null && (
            <g>
              <line
                x1={chart.todayX}
                y1={CHART_TOP}
                x2={chart.todayX}
                y2={CHART_TOP + chart.plotHeight}
                stroke="var(--border-color)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              <text
                x={chart.todayX + 4}
                y={CHART_TOP + 10}
                fontSize={9}
                fill="var(--text-tertiary)"
              >
                Hoy
              </text>
              <circle
                cx={chart.todayX}
                cy={chart.todayY}
                r={3}
                fill="var(--color-primary-strong)"
              />
            </g>
          )}

          <path
            data-series="contractual"
            d={chart.contractualPath}
            fill="none"
            stroke="var(--text-tertiary)"
            strokeWidth={3.5}
            strokeLinejoin="round"
            strokeLinecap="round"
            opacity={0.55}
          />
          <path
            data-series="actual-history"
            d={chart.historyPath}
            fill="none"
            stroke="var(--color-primary-strong)"
            strokeWidth={2.5}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          {chart.planPath && (
            <path
              data-series="actual-plan"
              d={chart.planPath}
              fill="none"
              stroke="var(--color-primary-strong)"
              strokeWidth={2.5}
              strokeDasharray="7 5"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          )}

          {chart.xTicks.map((tick) => (
            <g key={tick.date}>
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
                {formatMonthTick(tick.date)}
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Cuota actual"
          value={formatLoanAmount(loan, projection.actual.payment || loan.payment)}
          detail={
            planActive
              ? `Plan: +${formatLoanAmount(loan, appliedExtra)}`
              : isUva
                ? "Cuota en UVAs"
                : "Cuota fija en pesos"
          }
        />
        <StatCard
          label="Fin contractual"
          value={
            projection.contractual.end_date ? formatDateShort(projection.contractual.end_date) : "—"
          }
          detail="Cronograma original"
        />
        <StatCard
          label="Fin real/plan"
          value={projection.actual.end_date ? formatDateShort(projection.actual.end_date) : "—"}
          detail={
            installmentsSaved > 0 ? `${installmentsSaved} cuotas menos` : "Sin reducción de plazo"
          }
        />
        <StatCard
          label="Intereses ahorrados"
          value={formatLoanAmount(loan, interestSaved)}
          detail={
            isUva && loan.uva_value
              ? `${formatMoneyArs(interestSaved * loan.uva_value)} estimado`
              : "Desde hoy"
          }
        />
      </div>

      <p className="mt-3 text-xs text-[var(--text-tertiary)]">
        {isUva
          ? "Todos los valores del gráfico están en UVAs; no usamos una valuación histórica en pesos. "
          : ""}
        La línea real no inventa cancelaciones: el plazo sólo baja cuando un adelanto con reducir
        plazo elimina cuotas enteras. El plan es una simulación y no registra adelantos.
      </p>
    </div>
  );
}

function ProjectionShell({ children }: { children: ReactNode }) {
  return (
    <div className="card p-5">
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">Contractual vs. real</h3>
      <div className="mt-2">{children}</div>
    </div>
  );
}

function LegendLine({
  className,
  label,
  dashed = false,
}: {
  className: string;
  label: string;
  dashed?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        aria-hidden="true"
        className={
          dashed
            ? "w-5 border-t-2 border-dashed border-[var(--color-primary-strong)]"
            : `h-0.5 w-5 ${className}`
        }
      />
      {label}
    </span>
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

function dateValue(iso: string): number {
  const [year, month, day] = iso.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

function isoFromDay(value: number): string {
  return new Date(value).toISOString().slice(0, 10);
}

function formatMonthTick(iso: string): string {
  return new Intl.DateTimeFormat("es-AR", { month: "short", year: "2-digit" }).format(
    new Date(`${iso}T12:00:00`),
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
  xTicks: { date: string; x: number }[];
  contractualPath: string;
  historyPath: string;
  planPath: string;
  todayX: number | null;
  todayY: number;
}

function buildChart(projection: LoanProjectionData): ChartGeometry {
  const plotWidth = CHART_WIDTH - CHART_LEFT - CHART_RIGHT;
  const plotHeight = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;
  const allPoints = [
    ...projection.contractual.points,
    ...projection.actual.history,
    ...projection.actual.plan,
  ];
  const allDates = allPoints.length
    ? allPoints.map((point) => dateValue(point.date))
    : [dateValue(localTodayISO())];
  const xMin = Math.min(...allDates);
  const xMax = Math.max(...allDates);
  const safeXMax = xMax > xMin ? xMax : xMin + 30 * 86_400_000;
  const yMax = Math.max(1, ...allPoints.map((point) => point.balance));
  const x = (iso: string) => CHART_LEFT + ((dateValue(iso) - xMin) / (safeXMax - xMin)) * plotWidth;
  const y = (balance: number) =>
    CHART_TOP + (1 - Math.max(0, Math.min(balance, yMax)) / yMax) * plotHeight;
  const path = (points: LoanProjectionPoint[]) =>
    [...points]
      .sort((a, b) => dateValue(a.date) - dateValue(b.date))
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${x(point.date).toFixed(1)},${y(point.balance).toFixed(1)}`,
      )
      .join(" ");

  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const value = (yMax / 4) * index;
    return { value, y: y(value) };
  });

  const ticks = Array.from({ length: 5 }, (_, index) => {
    const stamp = xMin + ((safeXMax - xMin) * index) / 4;
    return { date: isoFromDay(stamp), x: x(isoFromDay(stamp)) };
  });
  const today = localTodayISO();
  const todayStamp = dateValue(today);
  const todayX =
    todayStamp >= xMin && todayStamp <= safeXMax
      ? CHART_LEFT + ((todayStamp - xMin) / (safeXMax - xMin)) * plotWidth
      : null;
  const todayPoint =
    projection.actual.history[projection.actual.history.length - 1] ??
    projection.actual.plan[0] ??
    projection.contractual.points[0];
  return {
    plotWidth,
    plotHeight,
    gridLines,
    xTicks: ticks,
    contractualPath: path(projection.contractual.points),
    historyPath: path(projection.actual.history),
    planPath: path(projection.actual.plan),
    todayX,
    todayY: todayPoint ? y(todayPoint.balance) : y(0),
  };
}
