import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { downloadMonthlyReportHtml, generateMonthlyReport, getMonthlyReports } from "../api/client";
import Dialog from "../components/ui/Dialog";
import EmptyState from "../components/ui/EmptyState";
import { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import { formatMoney } from "../utils/format";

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

type ReportStatus = "ready" | "pending" | "failed";

interface ReportRow {
  month: string;
  status: "ready" | "pending" | "failed" | "READY" | "PENDING" | "FAILED";
  total_expenses: number | null;
  generated_at: string | null;
  error_message?: string | null;
}

function normalizeStatus(status: ReportRow["status"]): ReportStatus {
  return status.toLowerCase() as ReportStatus;
}

function monthLabel(month: string) {
  const [year, monthNumber] = month.split("-");
  const name = MONTHS_ES[Number(monthNumber) - 1] ?? monthNumber;
  return `${name} ${year}`;
}

function generatedLabel(value: string | null) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

/**
 * Monthly reports live outside the account panel: they are a product surface,
 * not a setting. The page keeps every status visible, including FAILED, so an
 * old generation error never looks like an empty history.
 */
export default function ReportsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [showGenerateModal, setShowGenerateModal] = useState(false);
  const [retryingMonth, setRetryingMonth] = useState<string | null>(null);

  const {
    data: reportsData,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["monthly-reports"],
    queryFn: getMonthlyReports,
    refetchInterval: (query) => {
      const reports = query.state.data?.reports ?? [];
      return reports.some((report) => normalizeStatus(report.status) === "pending") ? 3000 : false;
    },
  });

  const generateMut = useMutation({
    mutationFn: generateMonthlyReport,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["monthly-reports"] });
      setShowGenerateModal(false);
      setRetryingMonth(null);
    },
    onError: () => setRetryingMonth(null),
  });

  const reports = useMemo(
    () => (reportsData?.reports ?? []) as ReportRow[],
    [reportsData?.reports],
  );

  const generatedMonths = useMemo(
    () => new Set(reports.filter((r) => normalizeStatus(r.status) === "ready").map((r) => r.month)),
    [reports],
  );

  const monthOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = now.getMonth();

    for (let i = 0; i < 12; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const value = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;

      // The backend exposes the current month only after 20:00 on its last day.
      if (date.getFullYear() === currentYear && date.getMonth() === currentMonth) {
        const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
        const deadline = new Date(Date.UTC(date.getFullYear(), date.getMonth(), lastDay, 23, 0, 0));
        if (now < deadline) continue;
      }

      if (!generatedMonths.has(value)) {
        options.push({ value, label: monthLabel(value) });
      }
    }
    return options;
  }, [generatedMonths]);

  const hasFailed = reports.some((report) => normalizeStatus(report.status) === "failed");

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
            Reportes
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--text-secondary)]">
            Un resumen mensual de tus finanzas para descargar y compartir.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowGenerateModal(true)}
          className="gnome-btn-primary-strong rounded-full text-sm"
        >
          <span aria-hidden="true" className="text-base leading-none">
            +
          </span>
          Generar reporte
        </button>
      </div>

      <div className="rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] px-4 py-3">
        <p className="text-sm font-medium text-[var(--text-primary)]">
          Se genera automáticamente el día 1 de cada mes
        </p>
        <p className="mt-1 text-xs text-[var(--text-tertiary)]">
          Si un mes falla, podés reintentarlo desde acá sin esperar al próximo cierre.
        </p>
      </div>

      {isError && (
        <QueryErrorBanner
          message="No pudimos cargar tus reportes. Revisá tu conexión y volvé a intentar."
          onRetry={() => refetch()}
        />
      )}

      {isLoading ? (
        <div className="grid gap-3" aria-busy="true">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
          <SkeletonCard lines={2} />
        </div>
      ) : reports.length === 0 ? (
        !isError && (
          <div className="card p-2">
            <EmptyState
              variant="illustration"
              icon="chart-bar"
              title="Todavía no hay reportes"
              description="El primero se genera solo al cierre del mes. También podés pedir uno de los últimos doce meses."
              action={{ label: "Generar reporte", onClick: () => setShowGenerateModal(true) }}
            />
          </div>
        )
      ) : (
        <div className="space-y-3">
          {hasFailed && (
            <div className="rounded-xl border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 px-4 py-3">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                Hay meses que no se pudieron generar
              </p>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Reintentá esos meses. El resto de tus reportes sigue disponible.
              </p>
            </div>
          )}

          {reports.map((report) => {
            const status = normalizeStatus(report.status);
            const isReady = status === "ready";
            const isPending = status === "pending";
            const isRetrying = retryingMonth === report.month && generateMut.isPending;
            const generated = generatedLabel(report.generated_at);

            return (
              <article
                key={report.month}
                className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-center"
              >
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg bg-[var(--color-primary)]/10 text-[var(--color-primary-strong)]">
                  <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none">
                    <path
                      d="M5 3h9l5 5v13H5V3z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path d="M14 3v5h5M8 13h8M8 17h6" stroke="currentColor" strokeWidth="1.6" />
                  </svg>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-[var(--text-primary)]">
                      {monthLabel(report.month)}
                    </h2>
                    {isReady && (
                      <span className="rounded-full bg-[var(--color-success)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-success-text)]">
                        Listo
                      </span>
                    )}
                    {isPending && (
                      <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-medium text-[var(--text-primary)]">
                        Generando
                      </span>
                    )}
                    {!isReady && !isPending && (
                      <span className="rounded-full bg-[var(--color-danger)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-danger-text)]">
                        No se pudo generar
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-[var(--text-tertiary)]">
                    {isReady && report.total_expenses != null
                      ? `${formatMoney(report.total_expenses, "ARS")} en gastos`
                      : isPending
                        ? "Estamos preparando el análisis del mes."
                        : "El reporte de este mes quedó incompleto."}
                    {generated ? ` · Generado el ${generated}` : ""}
                  </p>
                  {status === "failed" && report.error_message && (
                    <p className="mt-1 line-clamp-2 text-xs text-[var(--text-tertiary)]">
                      {report.error_message}
                    </p>
                  )}
                </div>

                {isReady ? (
                  <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                    <button
                      type="button"
                      onClick={() => navigate(`/reports/${report.month}`)}
                      className="gnome-btn-primary-strong text-sm"
                    >
                      Ver reporte
                    </button>
                    <button
                      type="button"
                      onClick={() => void downloadMonthlyReportHtml(report.month)}
                      className="gnome-btn-secondary text-sm"
                    >
                      Descargar HTML
                    </button>
                  </div>
                ) : isPending ? (
                  <span className="flex items-center gap-2 self-start text-xs text-[var(--text-tertiary)] sm:self-auto">
                    <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-[var(--color-primary)] border-t-transparent" />
                    Un momento
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setRetryingMonth(report.month);
                      generateMut.mutate(report.month);
                    }}
                    disabled={generateMut.isPending}
                    className="gnome-btn-primary-strong w-full text-sm disabled:opacity-60 sm:w-auto"
                  >
                    {isRetrying ? "Reintentando..." : "Reintentar"}
                  </button>
                )}
              </article>
            );
          })}
        </div>
      )}

      <Dialog
        isOpen={showGenerateModal}
        onClose={() => setShowGenerateModal(false)}
        title="Generar reporte"
        description="Elegí el mes que querés analizar. El reporte se prepara en segundo plano."
        size="md"
        footer={
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setShowGenerateModal(false)}
              className="rounded-md border border-[var(--border-color)] px-4 py-2 text-sm text-[var(--text-secondary)] transition hover:bg-[var(--color-base-alt)]"
            >
              Cancelar
            </button>
          </div>
        }
      >
        {monthOptions.length === 0 ? (
          <p className="py-4 text-center text-sm text-[var(--text-tertiary)]">
            Ya tenés reportes para todos los meses disponibles.
          </p>
        ) : (
          <div className="space-y-2">
            {monthOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                onClick={() => generateMut.mutate(option.value)}
                disabled={generateMut.isPending}
                className="w-full rounded-lg border border-[var(--border-color)] px-4 py-3 text-left text-sm text-[var(--text-primary)] transition hover:bg-[var(--color-base-alt)] disabled:opacity-50"
              >
                {option.label}
              </button>
            ))}
          </div>
        )}
        {generateMut.isError && (
          <p role="alert" className="mt-3 text-xs text-[var(--color-danger-text)]">
            No pudimos pedir el reporte. Probá de nuevo.
          </p>
        )}
      </Dialog>
    </div>
  );
}
