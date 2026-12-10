import { useEffect, useId, useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import type {
  Loan,
  LoanPrepaymentCreate,
  LoanPrepaymentPreview,
  LoanSchedule,
} from "../../types/loans";
import { loanErrorMessage, previewPrepayment } from "../../api/loans";
import DateInput from "../ui/DateInput";
import Field from "../ui/Field";
import {
  formatDateNumeric,
  formatDateShort,
  formatLoanAmount,
  formatMoneyArs,
  formatUva,
  localTodayISO,
} from "./loanMath";

interface LoanProjectionProps {
  loan: Loan;
  schedule?: LoanSchedule;
}

interface DatePoint {
  date: string;
  balance: number;
  installment?: number;
}

const CHART_WIDTH = 860;
const CHART_HEIGHT = 330;
const CHART_LEFT = 64;
const CHART_RIGHT = 24;
const CHART_TOP = 24;
const CHART_BOTTOM = 44;

/**
 * Real-flow projection with an optional single capital advance.
 *
 * The baseline comes from the stored schedule available from the loan load
 * date. The scenario is calculated by the backend preview endpoint with the
 * same rule B and date proration as a real advance; it never persists anything.
 */
export default function LoanProjection({ loan, schedule }: LoanProjectionProps) {
  const today = localTodayISO();
  const [amount, setAmount] = useState(0);
  const [unit, setUnit] = useState<Loan["unit"]>(loan.unit);
  const [date, setDate] = useState(today);
  const [scenario, setScenario] = useState<LoanPrepaymentPreview | null>(null);
  const titleId = useId().replace(/:/g, "");
  const descId = useId().replace(/:/g, "");

  const previewMutation = useMutation({
    mutationFn: (data: LoanPrepaymentCreate) => previewPrepayment(loan.id, data),
    onSuccess: (data) => setScenario(data),
  });

  useEffect(() => {
    setAmount(0);
    setUnit(loan.unit);
    setDate(today);
    setScenario(null);
    previewMutation.reset();
  }, [loan.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const pending = useMemo(
    () =>
      (schedule?.installments ?? [])
        .filter((installment) => installment.status === "pending")
        .sort((a, b) => a.number - b.number),
    [schedule],
  );
  const startDate = (loan.created_at ?? "").slice(0, 10) || loan.next_due_date;
  const baselinePoints = useMemo<DatePoint[]>(() => {
    if (pending.length === 0) return [];
    const points: DatePoint[] = [
      { date: startDate, balance: loan.current_balance, installment: loan.paid_installments },
    ];
    for (const installment of pending) {
      if (installment.due_date >= startDate) {
        points.push({
          date: installment.due_date,
          balance: installment.balance,
          installment: installment.number,
        });
      }
    }
    return points;
  }, [loan.current_balance, loan.paid_installments, pending, startDate]);

  const scenarioPending = useMemo(
    () =>
      (scenario?.installments ?? [])
        .filter((installment) => installment.status === "pending")
        .sort((a, b) => a.number - b.number),
    [scenario],
  );
  const scenarioPoints = useMemo<DatePoint[]>(() => {
    if (!scenario) return [];
    const advanceDate = scenario.date < startDate ? startDate : scenario.date;
    const points: DatePoint[] = [
      { date: startDate, balance: loan.current_balance, installment: loan.paid_installments },
      { date: advanceDate, balance: scenario.new_balance },
    ];
    for (const installment of scenarioPending) {
      if (installment.due_date >= startDate) {
        points.push({
          date: installment.due_date,
          balance: installment.balance,
          installment: installment.number,
        });
      }
    }
    return points;
  }, [loan.current_balance, loan.paid_installments, scenario, scenarioPending, startDate]);

  const baselineInterest = pending.reduce((sum, installment) => sum + installment.interest, 0);
  const scenarioInterest = scenarioPending.reduce(
    (sum, installment) => sum + installment.interest,
    0,
  );
  const baselinePayment = pending[0]?.amount ?? loan.payment;
  const scenarioPayment = scenarioPending[0]?.amount ?? 0;
  const savings = scenario ? Math.max(0, baselineInterest - scenarioInterest) : 0;
  const baselineEnd = pending[pending.length - 1]?.due_date ?? startDate;
  const scenarioEnd = scenario
    ? (scenarioPending[scenarioPending.length - 1]?.due_date ?? scenario.date)
    : baselineEnd;
  const uvaValue = loan.uva_value;
  const maxAmount = useMemo(() => {
    if (unit === loan.unit) return loan.current_balance;
    if (unit === "ARS") {
      return loan.current_balance_ars ?? loan.current_balance * (loan.uva_value ?? 1);
    }
    return loan.current_balance;
  }, [loan, unit]);
  const invalidAmount =
    amount <= 0 ||
    amount > maxAmount + 0.01 ||
    (uvaValue == null && unit === "ARS" && loan.unit === "UVA");
  const canCalculate =
    Boolean(schedule) &&
    pending.length > 0 &&
    !invalidAmount &&
    Boolean(date) &&
    !previewMutation.isPending;

  const resetScenario = () => {
    setScenario(null);
    previewMutation.reset();
  };

  const changeUnit = (next: Loan["unit"]) => {
    if (next === unit) return;
    setUnit(next);
    setAmount(0);
    resetScenario();
  };

  if (!schedule || pending.length === 0 || baselinePoints.length === 0) {
    return (
      <div className="card p-5">
        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
          Flujo normal vs adelanto de capital
        </h3>
        <p className="mt-2 text-sm text-[var(--text-secondary)]">
          Necesitamos el cronograma real del crédito para proyectar. Cuando esté disponible, vas a
          poder comparar el flujo normal con un adelanto puntual.
        </p>
      </div>
    );
  }

  const scenarioChartDate = scenario
    ? scenario.date < startDate
      ? startDate
      : scenario.date
    : undefined;
  const chart = buildChart(loan, baselinePoints, scenarioPoints, scenarioChartDate);

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-4">
        <div className="max-w-xl">
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Flujo normal vs adelanto de capital
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            La línea base usa el cronograma real desde la fecha de carga (
            {formatDateNumeric(startDate)}). El escenario calcula un adelanto puntual con la misma
            lógica del backend, sin modificar el crédito.
          </p>
        </div>
        <div className="w-full max-w-md space-y-3">
          {loan.unit === "UVA" && (
            <div
              role="group"
              aria-label="Unidad del adelanto"
              className="inline-flex rounded-lg border border-[var(--border-color)] bg-[var(--color-base-alt)] p-0.5"
            >
              {(["ARS", "UVA"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={unit === option}
                  onClick={() => changeUnit(option)}
                  className={`rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                    unit === option
                      ? "bg-[var(--color-surface)] text-[var(--text-primary)] shadow-sm"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              label={`Monto del adelanto (${unit})`}
              help={`Máximo disponible: ${formatScenarioAmount(unit, maxAmount)}.`}
            >
              <input
                type="number"
                min={0}
                max={maxAmount}
                step={unit === "UVA" ? 1 : 10_000}
                inputMode="decimal"
                value={amount || ""}
                onChange={(event) => {
                  setAmount(Math.max(0, Number(event.target.value) || 0));
                  resetScenario();
                }}
                className="input text-right tabular-nums"
                placeholder="0"
              />
            </Field>
            <Field label="Fecha del adelanto" help="Formato dd/mm/yyyy.">
              <DateInput
                value={date}
                onChange={(value) => {
                  setDate(value);
                  resetScenario();
                }}
              />
            </Field>
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-[var(--text-tertiary)]">
              {scenario
                ? `Escenario para ${formatScenarioAmount(unit, scenario.amount)} el ${formatDateNumeric(
                    scenario.date,
                  )}.`
                : "Ingresá un monto y una fecha para comparar."}
            </p>
            <button
              type="button"
              onClick={() => {
                previewMutation.mutate({
                  amount,
                  unit,
                  date,
                  strategy: "reduce_installment",
                });
              }}
              disabled={!canCalculate}
              aria-busy={previewMutation.isPending || undefined}
              className="gnome-btn-primary-strong shrink-0 text-sm disabled:opacity-50"
            >
              {previewMutation.isPending ? "Calculando…" : "Calcular escenario"}
            </button>
          </div>
          {invalidAmount && amount > 0 && (
            <p role="alert" className="text-xs text-[var(--color-danger-text)]">
              El monto no puede superar el saldo disponible.
            </p>
          )}
          {previewMutation.error && (
            <p role="alert" className="text-xs text-[var(--color-danger-text)]">
              {loanErrorMessage(previewMutation.error, "No pudimos calcular el escenario.")}
            </p>
          )}
        </div>
      </div>

      <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--text-tertiary)]" />
          Flujo normal
        </span>
        {scenario && (
          <span className="inline-flex items-center gap-2">
            <span aria-hidden="true" className="h-0.5 w-5 bg-[var(--color-primary-strong)]" />
            Escenario con adelanto
          </span>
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
            Flujo normal desde la carga del crédito hasta la cuota {loan.term_total}.
            {scenario
              ? ` Escenario con un adelanto de ${formatScenarioAmount(unit, scenario.amount)} el ${formatDateNumeric(
                  scenario.date,
                )}.`
              : " Todavía no hay un escenario de adelanto."}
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

          <path
            d={chart.baselinePath}
            fill="none"
            stroke="var(--text-tertiary)"
            strokeWidth={2}
            opacity={0.8}
          />
          {chart.scenarioPath && (
            <path
              d={chart.scenarioPath}
              fill="none"
              stroke="var(--color-primary-strong)"
              strokeWidth={2.5}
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

          {chart.advanceX != null && (
            <>
              <line
                x1={chart.advanceX}
                y1={CHART_TOP}
                x2={chart.advanceX}
                y2={CHART_TOP + chart.plotHeight}
                stroke="var(--color-warning)"
                strokeWidth={1.5}
                strokeDasharray="4 4"
                opacity={0.8}
              />
              <text
                x={chart.advanceX + chart.advanceLabelOffset}
                y={CHART_TOP + 14}
                textAnchor={chart.advanceLabelAnchor}
                fontSize={10}
                fontWeight={700}
                fill="var(--color-warning-text)"
              >
                Adelanto
              </text>
            </>
          )}
        </svg>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Próxima cuota"
          value={formatLoanAmount(loan, baselinePayment)}
          detail={
            scenario
              ? `Nueva: ${formatLoanAmount(loan, scenarioPayment)}`
              : "Flujo normal del cronograma"
          }
        />
        <StatCard
          label="Ahorro de intereses"
          value={scenario ? formatLoanAmount(loan, savings) : "—"}
          detail={
            scenario
              ? isUva(loan) && uvaValue
                ? `${formatMoneyArs(savings * uvaValue)} estimado`
                : "Escenario vs flujo normal"
              : "Calculá un adelanto"
          }
        />
        <StatCard
          label="Saldo después"
          value={scenario ? formatLoanAmount(loan, scenario.new_balance) : "—"}
          detail={
            scenario && isUva(loan) && uvaValue
              ? formatMoneyArs(scenario.new_balance * uvaValue)
              : "Capital remanente"
          }
        />
        <StatCard
          label="Fin del crédito"
          value={formatDateShort(scenario ? scenarioEnd : baselineEnd)}
          detail={
            scenario
              ? scenarioPayment > 0
                ? "Misma fecha de fin"
                : "Cancelación total"
              : "Cronograma actual"
          }
        />
      </div>

      {scenario && (
        <p className="mt-3 text-xs text-[var(--text-tertiary)]">
          Comisión estimada: {formatMoneyArs(scenario.fee)} · Total a desembolsar:{" "}
          {scenario.amount_ars != null ? formatMoneyArs(scenario.amount_ars + scenario.fee) : "—"}.
          El escenario no registra el adelanto.
        </p>
      )}
    </div>
  );
}

function isUva(loan: Loan): boolean {
  return loan.unit === "UVA";
}

function formatScenarioAmount(unit: Loan["unit"], value: number): string {
  return unit === "UVA" ? formatUva(value) : formatMoneyArs(value);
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
  baselinePath: string;
  scenarioPath: string;
  advanceX: number | null;
  advanceLabelOffset: number;
  advanceLabelAnchor: "start" | "end";
}

function buildChart(
  loan: Loan,
  baseline: DatePoint[],
  scenario: DatePoint[],
  advanceDate?: string,
): ChartGeometry {
  const plotWidth = CHART_WIDTH - CHART_LEFT - CHART_RIGHT;
  const plotHeight = CHART_HEIGHT - CHART_TOP - CHART_BOTTOM;
  const allPoints = scenario.length > 0 ? [...baseline, ...scenario] : baseline;
  const allDates = allPoints.map((point) => dateValue(point.date));
  const xMin = Math.min(...allDates);
  const xMax = Math.max(...allDates);
  const safeXMax = xMax > xMin ? xMax : xMin + 30 * 86_400_000;
  const yMax = Math.max(1, loan.current_balance, ...allPoints.map((point) => point.balance));
  const x = (iso: string) => CHART_LEFT + ((dateValue(iso) - xMin) / (safeXMax - xMin)) * plotWidth;
  const y = (balance: number) =>
    CHART_TOP + (1 - Math.max(0, Math.min(balance, yMax)) / yMax) * plotHeight;
  const path = (points: DatePoint[], sort = false) => {
    const ordered = sort
      ? [...points].sort((a, b) => dateValue(a.date) - dateValue(b.date))
      : points;
    return ordered
      .map(
        (point, index) =>
          `${index === 0 ? "M" : "L"}${x(point.date).toFixed(1)},${y(point.balance).toFixed(1)}`,
      )
      .join(" ");
  };

  const gridLines = Array.from({ length: 5 }, (_, index) => {
    const value = (yMax / 4) * index;
    return { value, y: y(value) };
  });

  const ticks = Array.from({ length: 5 }, (_, index) => {
    const stamp = xMin + ((safeXMax - xMin) * index) / 4;
    return { date: isoFromDay(stamp), x: x(isoFromDay(stamp)) };
  });
  const advanceX = advanceDate ? x(advanceDate) : null;
  const advanceLabelOffset = advanceX != null && advanceX > CHART_LEFT + plotWidth * 0.68 ? -8 : 8;

  return {
    plotWidth,
    plotHeight,
    gridLines,
    xTicks: ticks,
    baselinePath: path(baseline),
    scenarioPath: scenario.length > 0 ? path(scenario, true) : "",
    advanceX,
    advanceLabelOffset,
    advanceLabelAnchor: advanceLabelOffset < 0 ? "end" : "start",
  };
}
