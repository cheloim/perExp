import { useMemo, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import {
  downloadMonthlyReportHtml,
  fetchMonthlyReportHtml,
  getMonthlyReportDetail,
} from "../api/client";
import { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import { formatMoney } from "../utils/format";
import type {
  MonthlyReportData,
  ReportComparison,
  ReportLoan,
  ReportNextEvent,
  ReportPrepayment,
} from "../types/reports";

const MONTHS_ES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

function monthLabel(month: string): string {
  const [year, monthNumber] = month.split("-");
  const name = MONTHS_ES[Number(monthNumber) - 1] ?? monthNumber;
  return `${name} ${year}`;
}

function monthShort(month: string): string {
  const [, monthNumber] = month.split("-");
  return (MONTHS_ES[Number(monthNumber) - 1] ?? monthNumber).slice(0, 3);
}

function previousMonthName(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const previous = new Date(year, monthNumber - 2, 1);
  return MONTHS_ES[previous.getMonth()] ?? "";
}

function formatPercent(value: number | null | undefined, digits = 1): string {
  return `${Number(value ?? 0).toLocaleString("es-AR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}%`;
}

function formatUnit(value: number | null | undefined, unit: string): string {
  if (unit === "UVA") {
    return `${Number(value ?? 0).toLocaleString("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })} UVA`;
  }
  return formatMoney(Number(value ?? 0), "ARS");
}

function InfoDot({ tip }: { tip: string }) {
  return (
    <span
      tabIndex={0}
      className="group relative inline-grid h-4 w-4 place-items-center rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] text-[9px] font-bold text-[var(--text-tertiary)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
      aria-label={tip}
    >
      i
      <span
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full z-30 mt-1 hidden w-60 rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)] p-2 text-left text-[11px] font-normal leading-snug text-[var(--text-secondary)] shadow-lg group-hover:block group-focus-within:block"
      >
        {tip}
      </span>
    </span>
  );
}

function SummaryItem({
  label,
  value,
  detail,
  tip,
}: {
  label: string;
  value: ReactNode;
  detail: ReactNode;
  tip: string;
}) {
  return (
    <div className="bg-[var(--color-surface)] p-3">
      <span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
        {label}
      </span>
      <strong className="mt-1 block text-xl font-semibold tabular-nums text-[var(--text-primary)]">
        {value}
      </strong>
      <span className="mt-0.5 flex items-center gap-1 text-[11px] text-[var(--text-secondary)]">
        {detail}
        <InfoDot tip={tip} />
      </span>
    </div>
  );
}

function TrendBars({ data }: { data: MonthlyReportData }) {
  const points = data.trend_history ?? [];
  const maximum = Math.max(...points.map((point) => point.expenses), 1);
  if (points.length === 0) {
    return <p className="text-sm text-[var(--text-tertiary)]">Sin historial de meses.</p>;
  }
  return (
    <div className="flex h-44 items-end gap-2" aria-label="Gasto mensual">
      {points.map((point, index) => (
        <div
          key={point.month}
          className="flex h-full flex-1 flex-col items-center justify-end gap-1"
        >
          <span className="text-[9px] tabular-nums text-[var(--text-tertiary)]">
            {Math.round(point.expenses / 1000)}k
          </span>
          <div
            className={`w-full max-w-12 rounded-t ${
              index === points.length - 1
                ? "bg-[var(--color-primary)]"
                : "bg-[var(--color-primary)]/20"
            }`}
            style={{ height: `${Math.max(4, (point.expenses / maximum) * 100)}%` }}
          />
          <span className="text-[9px] text-[var(--text-tertiary)]">{monthShort(point.month)}</span>
        </div>
      ))}
    </div>
  );
}

function CategoryBars({ data }: { data: MonthlyReportData }) {
  const categories = data.all_categories ?? [];
  const top = categories.slice(0, 5);
  const others = categories.slice(5);
  const total = data.total_expenses || 1;
  const max = Math.max(...categories.map((category) => category.total), 1);
  const rows = [
    ...top,
    ...(others.length
      ? [
          {
            name: `Otros (${others.length})`,
            total: others.reduce((sum, category) => sum + category.total, 0),
            count: others.reduce((sum, category) => sum + category.count, 0),
            color: "var(--text-tertiary)",
          },
        ]
      : []),
  ];
  if (rows.length === 0) {
    return <p className="text-sm text-[var(--text-tertiary)]">Sin gastos categorizados.</p>;
  }
  const comparison = new Map((data.compare_3m ?? []).map((item) => [item.name, item]));
  return (
    <div className="space-y-1">
      {rows.map((category) => {
        const compare = comparison.get(category.name);
        return (
          <div
            key={category.name}
            className="grid grid-cols-[92px_minmax(0,1fr)_72px] items-center gap-2 rounded-md px-1 py-1 text-[11px]"
          >
            <span className="flex min-w-0 items-center gap-1.5 truncate text-[var(--text-secondary)]">
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-sm"
                style={{ background: category.color }}
              />
              {category.name}
            </span>
            <span className="h-1.5 overflow-hidden rounded-full bg-[var(--color-base-alt)]">
              <span
                className="block h-full rounded-full"
                style={{ width: `${(category.total / max) * 100}%`, background: category.color }}
              />
            </span>
            <span className="text-right tabular-nums text-[var(--text-primary)]">
              {formatMoney(category.total, "ARS")}
              <small className="block text-[9px] font-normal text-[var(--text-tertiary)]">
                {formatPercent((category.total / total) * 100, 0)}
                {compare
                  ? ` · ${compare.delta >= 0 ? "+" : ""}${formatPercent((compare.delta / (compare.average || 1)) * 100, 0)}`
                  : ""}
              </small>
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ProgressDonut({ loan }: { loan: ReportLoan }) {
  const term = loan.term_total || 1;
  const paid = Math.min(term, loan.paid_installments || 0);
  const remaining = Math.min(term - paid, loan.remaining_installments || 0);
  const annulled = Math.max(0, Math.min(term - paid - remaining, loan.annulled_installments || 0));
  const paidPct = (paid / term) * 100;
  const remainingPct = (remaining / term) * 100;
  const annulledPct = (annulled / term) * 100;
  const circumference = 2 * Math.PI * 48;
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg
        viewBox="0 0 120 120"
        className="h-28 w-28 shrink-0"
        role="img"
        aria-label={`${paid} de ${term} cuotas pagadas`}
      >
        <circle
          cx="60"
          cy="60"
          r="48"
          fill="none"
          stroke="var(--color-base-alt)"
          strokeWidth="12"
        />
        <circle
          cx="60"
          cy="60"
          r="48"
          fill="none"
          stroke="var(--color-success)"
          strokeWidth="12"
          strokeDasharray={`${(paidPct / 100) * circumference} ${circumference}`}
          transform="rotate(-90 60 60)"
        />
        <circle
          cx="60"
          cy="60"
          r="48"
          fill="none"
          stroke="var(--color-primary)"
          strokeWidth="12"
          strokeDasharray={`${(remainingPct / 100) * circumference} ${circumference}`}
          transform={`rotate(${-90 + paidPct * 3.6} 60 60)`}
        />
        <circle
          cx="60"
          cy="60"
          r="48"
          fill="none"
          stroke="var(--color-success)"
          strokeOpacity="0.4"
          strokeWidth="12"
          strokeDasharray={`${(annulledPct / 100) * circumference} ${circumference}`}
          transform={`rotate(${-90 + (paidPct + remainingPct) * 3.6} 60 60)`}
        />
        <text
          x="60"
          y="57"
          textAnchor="middle"
          fontSize="18"
          fontWeight="700"
          fill="var(--text-primary)"
        >
          {paid}/{term}
        </text>
        <text x="60" y="72" textAnchor="middle" fontSize="8" fill="var(--text-secondary)">
          pagadas
        </text>
      </svg>
      <div className="min-w-0 flex-1">
        <strong className="text-sm text-[var(--text-primary)]">
          {paid} de {term} cuotas pagadas
        </strong>
        <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
          Quedan {remaining} cuotas
          {annulled > 0 ? ` y el adelanto anuló ${annulled}.` : "."}
        </p>
        <div className="mt-2 flex flex-wrap gap-3 text-[10px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <i className="h-2 w-2 rounded-sm bg-[var(--color-success)]" /> Pagadas
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="h-2 w-2 rounded-sm bg-[var(--color-primary)]" /> Restantes
          </span>
          <span className="inline-flex items-center gap-1">
            <i className="h-2 w-2 rounded-sm bg-[var(--color-success)]/40" /> Anuladas
          </span>
        </div>
      </div>
    </div>
  );
}

function PrepaymentImpact({ prepayment }: { prepayment: ReportPrepayment }) {
  const impact = prepayment.impact;
  if (!impact) {
    return (
      <div className="rounded-xl border border-[var(--border-color)] p-4 text-sm text-[var(--text-secondary)]">
        El adelanto no tiene snapshot de impacto (registro legacy).
      </div>
    );
  }
  const unit = prepayment.unit;
  return (
    <section className="rounded-xl border border-[var(--color-primary)]/30 bg-[var(--color-primary)]/5 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">
            Impacto del último adelanto
          </h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            {prepayment.entity} · {prepayment.date} · {prepayment.amount} a capital
          </p>
        </div>
        <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-1 text-[10px] font-semibold text-[var(--color-success-text)]">
          {prepayment.strategy === "reduce_term" ? "Reducir plazo" : "Bajar cuota"}
        </span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg bg-[var(--color-surface)] p-3">
          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Interés próximo período
          </span>
          <div className="mt-1 flex flex-wrap items-baseline gap-1">
            <span className="text-xs text-[var(--text-tertiary)]">
              {formatUnit(impact.next_interest_before, unit)}
            </span>
            <span className="text-[var(--text-tertiary)]">→</span>
            <strong className="text-lg tabular-nums text-[var(--color-success-text)]">
              {formatUnit(impact.next_interest_after, unit)}
            </strong>
          </div>
          <span className="text-[10px] text-[var(--color-success-text)]">
            −{formatUnit(impact.interest_saved_next_period, unit)}
          </span>
        </div>
        <div className="rounded-lg bg-[var(--color-surface)] p-3">
          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Cuota
          </span>
          <strong className="mt-1 block text-sm tabular-nums text-[var(--text-primary)]">
            {formatUnit(impact.payment_before, unit)} → {formatUnit(impact.payment_after, unit)}
          </strong>
          <span className="text-[10px] text-[var(--text-secondary)]">
            {impact.remaining_installments_before} → {impact.remaining_installments_after} cuotas
          </span>
        </div>
        <div className="rounded-lg bg-[var(--color-surface)] p-3">
          <span className="block text-[9px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Saldo
          </span>
          <strong className="mt-1 block text-sm tabular-nums text-[var(--text-primary)]">
            {formatUnit(impact.balance_before, unit)} → {formatUnit(impact.balance_after, unit)}
          </strong>
          <span className="text-[10px] text-[var(--text-secondary)]">
            Ahorro total: {formatUnit(impact.total_interest_saved, unit)}
          </span>
        </div>
      </div>
      <p className="mt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
        El adelanto se imputa a capital; el interés del próximo período se calcula sobre el saldo
        nuevo. Comisión: {prepayment.fee}.
      </p>
    </section>
  );
}

function NextMonthCard({ data }: { data: MonthlyReportData }) {
  const next = data.next_month;
  if (!next) return null;
  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">
            {MONTHS_ES[Number(next.month.split("-")[1]) - 1] ?? next.month} en el calendario
          </h2>
          <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
            Próximos 30 días · contexto para decidir gastos
          </p>
        </div>
        <span className="rounded-full bg-[var(--color-warning)]/15 px-2 py-1 text-[10px] font-semibold text-[var(--color-warning-text)]">
          {next.events.length} fechas
        </span>
      </div>
      <div className="mt-3 divide-y divide-[var(--border-color)]">
        {next.events.map((event: ReportNextEvent) => (
          <div key={`${event.date}-${event.name}`} className="flex gap-3 py-2">
            <span className="w-14 shrink-0 text-[10px] font-semibold tabular-nums text-[var(--color-primary-strong)]">
              {event.date.slice(5)}
            </span>
            <div className="min-w-0">
              <strong className="block text-xs text-[var(--text-primary)]">{event.name}</strong>
              <span className="block text-[11px] leading-relaxed text-[var(--text-secondary)]">
                {event.note}
              </span>
            </div>
          </div>
        ))}
      </div>
      {next.suggested_reserve_display && (
        <div className="mt-3 rounded-lg border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">
            Si querés cubrir gastos extraordinarios:
          </strong>{" "}
          reservá {next.suggested_reserve_display}. Sale de tu promedio de 3 meses; no es una
          predicción.
        </div>
      )}
    </section>
  );
}

function AnalysisPanel({ data }: { data: MonthlyReportData }) {
  const analysis = data.analysis ?? {};
  const compare = data.compare_3m ?? [];
  const signals = data.signals ?? [];
  return (
    <section className="card p-4">
      <h2 className="text-sm font-semibold text-[var(--text-primary)]">Análisis del mes</h2>
      <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
        {analysis.resume || analysis.summary || "Sin análisis narrativo disponible."}
      </p>
      {signals.length > 0 && (
        <ul className="mt-3 space-y-1.5">
          {signals.map((signal) => (
            <li
              key={`${signal.kind}-${signal.message}`}
              className="flex gap-2 text-[11px] text-[var(--text-secondary)]"
            >
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--color-primary)]" />
              {signal.message}
            </li>
          ))}
        </ul>
      )}
      {compare.length > 0 && (
        <table className="mt-3 w-full text-[10px]">
          <thead>
            <tr className="border-b border-[var(--border-color)] text-left text-[8px] uppercase tracking-wider text-[var(--text-tertiary)]">
              <th className="pb-1">Categoría</th>
              <th className="pb-1 text-right">Este mes</th>
              <th className="pb-1 text-right">Promedio 3m</th>
              <th className="pb-1 text-right">Diferencia</th>
            </tr>
          </thead>
          <tbody>
            {compare.slice(0, 6).map((item: ReportComparison) => (
              <tr key={item.name} className="border-b border-[var(--border-color)] last:border-0">
                <td className="py-1 text-[var(--text-secondary)]">{item.name}</td>
                <td className="py-1 text-right tabular-nums">{formatMoney(item.current, "ARS")}</td>
                <td className="py-1 text-right tabular-nums">{formatMoney(item.average, "ARS")}</td>
                <td
                  className={`py-1 text-right tabular-nums ${item.delta <= 0 ? "text-[var(--color-success-text)]" : "text-[var(--color-danger-text)]"}`}
                >
                  {formatMoney(item.delta, "ARS")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {analysis.concern && (
        <p className="mt-3 rounded-lg bg-[var(--color-warning)]/10 p-2 text-[11px] text-[var(--color-warning-text)]">
          <strong>Ojo:</strong> {analysis.concern}
        </p>
      )}
      {analysis.tip && (
        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
          <strong className="text-[var(--text-primary)]">Consejo:</strong> {analysis.tip}
        </p>
      )}
    </section>
  );
}

export default function ReportDetailPage() {
  const { month = "" } = useParams<{ month: string }>();
  const [tab, setTab] = useState<"resumen" | "creditos">("resumen");
  const [analysisOpen, setAnalysisOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["monthly-report-detail", month],
    queryFn: () => getMonthlyReportDetail(month),
    enabled: Boolean(month),
  });

  const credits = data?.credits;
  const hasCredits = Boolean(credits && credits.active_count > 0);
  const futureByMonth = data?.future_by_month ?? [];
  const futureItems = data?.future_installments ?? [];
  const latestPrepayment = credits?.prepayments?.[0];
  const latestLoan =
    credits?.loans.find((loan) => loan.loan_id === latestPrepayment?.loan_id) ?? credits?.loans[0];

  const decisionBudgets = useMemo(
    () => (data?.budgets ?? []).filter((budget) => budget.percentage >= 90).slice(0, 2),
    [data?.budgets],
  );
  const nextInstallment = futureItems[0];

  if (isLoading) {
    return (
      <div className="space-y-4">
        <SkeletonCard lines={3} />
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonCard lines={5} />
          <SkeletonCard lines={5} />
        </div>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <QueryErrorBanner
        message="No pudimos cargar este reporte. Revisá tu conexión o volvé a la lista."
        onRetry={() => void refetch()}
      />
    );
  }

  const label = monthLabel(data.month);
  const generated = data.generated_at
    ? new Date(data.generated_at).toLocaleDateString("es-AR", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : null;

  const download = async () => {
    setExportError(null);
    try {
      await downloadMonthlyReportHtml(data.month);
    } catch {
      setExportError("No pudimos generar el HTML. Probá de nuevo.");
    }
  };

  const print = async () => {
    setExportError(null);
    // Open the tab synchronously so the browser does not treat the awaited
    // fetch as a popup.
    const printWindow = window.open("about:blank", "_blank");
    try {
      const blob = await fetchMonthlyReportHtml(data.month);
      const url = URL.createObjectURL(blob);
      if (printWindow) {
        printWindow.location.href = url;
      } else {
        window.location.assign(url);
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      printWindow?.close();
      setExportError("No pudimos abrir la versión imprimible.");
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/reports"
          className="text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          ← Reportes
        </Link>
        <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] px-2 py-1 text-[10px] font-semibold text-[var(--text-secondary)]">
              {label}
            </span>
            <h1 className="mt-2 text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
              Reporte de {label.toLowerCase()}
            </h1>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              Tu mes, en orden.{generated ? ` Generado el ${generated}.` : ""}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void download()}
              className="gnome-btn-secondary text-sm"
            >
              Descargar HTML
            </button>
            <button
              type="button"
              onClick={() => void print()}
              className="gnome-btn-primary-strong text-sm"
            >
              Imprimir
            </button>
          </div>
        </div>
      </div>

      {exportError && (
        <div
          role="alert"
          className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-danger-text)]"
        >
          {exportError}
        </div>
      )}

      <nav
        className="flex gap-1 border-b border-[var(--border-color)]"
        role="tablist"
        aria-label="Secciones del reporte"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "resumen"}
          onClick={() => setTab("resumen")}
          className={`border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
            tab === "resumen"
              ? "border-[var(--color-primary)] text-[var(--text-primary)]"
              : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          }`}
        >
          Resumen
        </button>
        {hasCredits && (
          <button
            type="button"
            role="tab"
            aria-selected={tab === "creditos"}
            onClick={() => setTab("creditos")}
            className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
              tab === "creditos"
                ? "border-[var(--color-primary)] text-[var(--text-primary)]"
                : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Créditos
            <span className="rounded-full bg-[var(--color-base-alt)] px-1.5 py-0.5 text-[9px]">
              {credits?.active_count}
            </span>
          </button>
        )}
      </nav>

      {tab === "resumen" ? (
        <>
          <div className="grid overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] sm:grid-cols-2 lg:grid-cols-4">
            <SummaryItem
              label="Gastaste"
              value={formatMoney(data.total_expenses, "ARS")}
              detail={
                <span className="inline-flex items-center gap-1">
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[9px] font-bold ${data.mom_change <= 0 ? "bg-[var(--color-success)]/10 text-[var(--color-success-text)]" : "bg-[var(--color-danger)]/10 text-[var(--color-danger-text)]"}`}
                  >
                    {data.mom_change > 0 ? "↑" : "↓"} {formatPercent(Math.abs(data.mom_change))}
                  </span>
                  vs {previousMonthName(data.month).toLowerCase()}
                </span>
              }
              tip={`Mes anterior: ${formatMoney(data.previous_total, "ARS")}`}
            />
            <SummaryItem
              label="Ahorraste"
              value={formatMoney((data.total_income || 0) - (data.total_expenses || 0), "ARS")}
              detail={`${formatPercent(data.savings_rate)} de los ingresos`}
              tip={`Ingresos: ${formatMoney(data.total_income, "ARS")}`}
            />
            <SummaryItem
              label="Presupuesto"
              value={formatPercent(data.budget_summary?.total_percentage ?? 0, 0)}
              detail={`${formatMoney(data.budget_summary?.total_spent ?? 0, "ARS")} usado`}
              tip={`Límite: ${formatMoney(data.budget_summary?.total_budget ?? 0, "ARS")}`}
            />
            <SummaryItem
              label="Próximos 30 días"
              value={formatMoney(data.future_installments_total ?? 0, "ARS")}
              detail={`${data.future_installments_count ?? 0} compromisos`}
              tip="Cuotas y suscripciones pendientes"
            />
          </div>

          {data.novelty && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 px-3 py-2 text-xs text-[var(--text-secondary)]">
              <span className="h-2 w-2 rounded-full bg-[var(--color-primary)]" />
              <p className="min-w-0 flex-1">
                <strong className="text-[var(--text-primary)]">Novedad:</strong>{" "}
                {data.novelty.message}
              </p>
              <button
                type="button"
                onClick={() => setAnalysisOpen((open) => !open)}
                className="text-[11px] font-semibold text-[var(--color-primary-strong)]"
              >
                {analysisOpen ? "Ocultar análisis" : "Ver análisis"}
              </button>
            </div>
          )}

          {analysisOpen && <AnalysisPanel data={data} />}

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">Cómo viene</h2>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    Últimos 6 meses · gasto mensual
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <TrendBars data={data} />
              </div>
            </section>

            <section className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">A dónde fue</h2>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    Top 5 + otros · sobre {formatMoney(data.total_expenses, "ARS")}
                  </p>
                </div>
              </div>
              <div className="mt-3">
                <CategoryBars data={data} />
              </div>
            </section>

            <section className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">Compromisos</h2>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    Cuotas + suscripciones
                  </p>
                </div>
                <Link
                  to="/installments"
                  className="text-[10px] font-semibold text-[var(--color-primary-strong)]"
                >
                  Ver detalle
                </Link>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {futureByMonth.slice(0, 3).map((item) => (
                  <div key={item.month} className="rounded-lg bg-[var(--color-base-alt)] p-2.5">
                    <span className="text-[9px] font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
                      {monthShort(item.month)}
                    </span>
                    <strong className="mt-1 block text-sm tabular-nums text-[var(--text-primary)]">
                      {formatMoney(item.total, "ARS")}
                    </strong>
                    <span className="text-[9px] text-[var(--text-secondary)]">
                      {item.count} movimientos
                    </span>
                  </div>
                ))}
              </div>
              <ul className="mt-3 space-y-1">
                {futureItems.slice(0, 3).map((item) => (
                  <li
                    key={`${item.date}-${item.description}`}
                    className="flex items-center justify-between gap-2 border-b border-[var(--border-color)] py-1.5 text-[10px] last:border-0"
                  >
                    <span className="truncate text-[var(--text-secondary)]">
                      {item.date} · {item.description}
                    </span>
                    <strong className="tabular-nums text-[var(--text-primary)]">
                      {formatMoney(item.amount, "ARS")}
                    </strong>
                  </li>
                ))}
              </ul>
            </section>

            <section className="card border-[var(--color-primary)]/20 bg-[var(--color-primary)]/5 p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">Para decidir</h2>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    Acciones con impacto
                  </p>
                </div>
                <span className="rounded-full bg-[var(--color-warning)]/15 px-2 py-1 text-[10px] font-semibold text-[var(--color-warning-text)]">
                  Revisar
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {decisionBudgets.map((budget) => (
                  <div
                    key={budget.category_name}
                    className="flex items-start justify-between gap-2 text-[11px]"
                  >
                    <div>
                      <strong className="block text-[var(--text-primary)]">
                        {budget.category_name} al {formatPercent(budget.percentage, 0)}
                      </strong>
                      <span className="text-[var(--text-secondary)]">
                        {formatMoney(budget.spent, "ARS")} de{" "}
                        {formatMoney(budget.budget_amount, "ARS")}
                      </span>
                    </div>
                    <Link
                      to="/budget"
                      className="shrink-0 rounded-md bg-[var(--color-primary)] px-2 py-1 text-[10px] font-semibold text-white"
                    >
                      Ajustar
                    </Link>
                  </div>
                ))}
                {nextInstallment && (
                  <div className="flex items-start justify-between gap-2 border-t border-[var(--border-color)] pt-2 text-[11px]">
                    <div>
                      <strong className="block text-[var(--text-primary)]">
                        {nextInstallment.description}
                      </strong>
                      <span className="text-[var(--text-secondary)]">
                        {nextInstallment.date} · {formatMoney(nextInstallment.amount, "ARS")}
                      </span>
                    </div>
                    <Link
                      to="/installments"
                      className="shrink-0 rounded-md bg-[var(--color-primary)] px-2 py-1 text-[10px] font-semibold text-white"
                    >
                      Recordar
                    </Link>
                  </div>
                )}
                {!decisionBudgets.length && !nextInstallment && (
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {data.analysis?.next_month_suggestion || "Sin acciones urgentes este mes."}
                  </p>
                )}
              </div>
            </section>
          </div>

          <NextMonthCard data={data} />

          {hasCredits && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-color)] pt-3 text-[11px] text-[var(--text-tertiary)]">
              <span>
                Tenés {credits?.active_count} créditos activos. El impacto del último adelanto está
                en la pestaña Créditos.
              </span>
              <button
                type="button"
                onClick={() => setTab("creditos")}
                className="font-semibold text-[var(--color-primary-strong)]"
              >
                Ir a Créditos →
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="space-y-4">
          <div className="grid overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--border-color)] sm:grid-cols-2 lg:grid-cols-4">
            <SummaryItem
              label="Deuda total"
              value={credits?.total_debt_display ?? "—"}
              detail={`${credits?.active_count ?? 0} créditos activos`}
              tip="Saldo de capital de los créditos activos"
            />
            <SummaryItem
              label="Próxima cuota"
              value={credits?.next_payment_display ?? "—"}
              detail={credits?.next_due_date ?? "Sin fecha"}
              tip="Próximo vencimiento entre todos los créditos"
            />
            <SummaryItem
              label="Cuotas pendientes"
              value={credits?.pending_installments ?? 0}
              detail="Entre todos los créditos"
              tip="Incluye cuotas pendientes después de los adelantos"
            />
            <SummaryItem
              label="Último adelanto"
              value={latestPrepayment?.amount ?? "—"}
              detail={latestPrepayment?.date ?? "Sin adelantos en el mes"}
              tip="Adelanto de capital registrado en el mes"
            />
          </div>

          {latestPrepayment && <PrepaymentImpact prepayment={latestPrepayment} />}

          {latestLoan && (
            <section className="card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                    Avance del crédito
                  </h2>
                  <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                    {latestLoan.type} · {latestLoan.entity}
                  </p>
                </div>
                <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-1 text-[10px] font-semibold text-[var(--color-success-text)]">
                  {latestLoan.term_total > 0
                    ? Math.round((latestLoan.paid_installments / latestLoan.term_total) * 100)
                    : 0}
                  % pagado
                </span>
              </div>
              <div className="mt-3">
                <ProgressDonut loan={latestLoan} />
              </div>
            </section>
          )}

          <section className="card overflow-x-auto p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                  Créditos activos
                </h2>
                <p className="mt-1 text-[11px] text-[var(--text-tertiary)]">
                  Saldo y próximos vencimientos
                </p>
              </div>
              <Link
                to="/loans"
                className="text-[10px] font-semibold text-[var(--color-primary-strong)]"
              >
                Ver todos
              </Link>
            </div>
            <table className="mt-3 w-full min-w-[560px] text-[11px]">
              <thead>
                <tr className="border-b border-[var(--border-color)] text-left text-[8px] uppercase tracking-wider text-[var(--text-tertiary)]">
                  <th className="pb-1">Crédito</th>
                  <th className="pb-1 text-right">Saldo</th>
                  <th className="pb-1 text-right">Cuota</th>
                  <th className="pb-1 text-right">Próximo</th>
                  <th className="pb-1 text-right">Cuotas</th>
                </tr>
              </thead>
              <tbody>
                {(credits?.loans ?? []).map((loan) => (
                  <tr
                    key={loan.loan_id}
                    className="border-b border-[var(--border-color)] last:border-0"
                  >
                    <td className="py-2">
                      <strong className="block text-[11px] text-[var(--text-primary)]">
                        {loan.type}
                      </strong>
                      <small className="text-[9px] text-[var(--text-tertiary)]">
                        {loan.entity}
                      </small>
                    </td>
                    <td className="py-2 text-right tabular-nums">{loan.balance}</td>
                    <td className="py-2 text-right tabular-nums">{loan.payment}</td>
                    <td className="py-2 text-right tabular-nums">{loan.next_due_date}</td>
                    <td className="py-2 text-right tabular-nums">
                      <span className="inline-flex items-center gap-1">
                        {loan.remaining_installments}
                        <InfoDot
                          tip={`${loan.paid_installments} pagadas · ${loan.annulled_installments} anuladas · plazo original ${loan.term_total}`}
                        />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--color-base)] p-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            <strong className="text-[var(--text-primary)]">Cómo se calcula:</strong> el adelanto se
            imputa a capital. Si anula al menos una cuota completa, el sistema reduce el plazo; si
            no, mantiene el plazo y baja la cuota. El impacto queda guardado y se incluye en el
            próximo reporte.
          </div>
        </div>
      )}
    </div>
  );
}
