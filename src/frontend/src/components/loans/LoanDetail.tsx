import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type {
  Loan,
  LoanPrepaymentCreate,
  LoanPrepaymentUpdate,
  LoanSchedule,
} from "../../types/loans";
import { getLoanPrepayments } from "../../api/loans";
import { ConfirmDialog } from "../ConfirmDialog";
import Dialog from "../ui/Dialog";
import SymbolicIcon from "../SymbolicIcon";
import LoanPrepaymentModal from "./LoanPrepaymentModal";
import LoanPrepaymentsTab from "./LoanPrepaymentsTab";
import LoanProjection from "./LoanProjection";
import LoanScheduleView from "./LoanSchedule";
import {
  formatDateNumeric,
  formatLoanAmount,
  formatMoneyArs,
  formatPercent,
  remainingInterest,
  STATUS_LABEL,
  typeLabel,
} from "./loanMath";

type TabKey = "schedule" | "projection" | "prepayments" | "data";

const TABS: { key: TabKey; label: string }[] = [
  { key: "schedule", label: "Cronograma" },
  { key: "projection", label: "Proyección" },
  { key: "prepayments", label: "Adelantos de capital" },
  { key: "data", label: "Datos del crédito" },
];

interface LoanDetailProps {
  loan: Loan;
  schedule?: LoanSchedule;
  isScheduleLoading: boolean;
  isScheduleError: boolean;
  onRetrySchedule: () => void;
  onPay: (installmentNumber: number) => Promise<unknown>;
  isPayPending: boolean;
  payError?: string | null;
  onConfirmPrepayment: (data: LoanPrepaymentCreate) => Promise<unknown>;
  isPrepayPending: boolean;
  prepayError?: string | null;
  onEditNextInstallment: (amount: number) => Promise<unknown>;
  isEditNextPending: boolean;
  editNextError?: string | null;
  onCancel: () => Promise<unknown>;
  isCancelPending: boolean;
  cancelError?: string | null;
  onDelete: () => Promise<unknown>;
  isDeletePending: boolean;
  deleteError?: string | null;
  onUpdatePrepayment: (prepaymentId: number, data: LoanPrepaymentUpdate) => Promise<unknown>;
  isUpdatePrepaymentPending: boolean;
  updatePrepaymentError?: string | null;
  onDeletePrepayment: (prepaymentId: number) => Promise<unknown>;
  isDeletePrepaymentPending: boolean;
  deletePrepaymentError?: string | null;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

export default function LoanDetail({
  loan,
  schedule,
  isScheduleLoading,
  isScheduleError,
  onRetrySchedule,
  onPay,
  isPayPending,
  payError = null,
  onConfirmPrepayment,
  isPrepayPending,
  prepayError = null,
  onEditNextInstallment,
  isEditNextPending,
  editNextError = null,
  onCancel,
  isCancelPending,
  cancelError = null,
  onDelete,
  isDeletePending,
  deleteError = null,
  onUpdatePrepayment,
  isUpdatePrepaymentPending,
  updatePrepaymentError = null,
  onDeletePrepayment,
  isDeletePrepaymentPending,
  deletePrepaymentError = null,
}: LoanDetailProps) {
  const [tab, setTab] = useState<TabKey>("schedule");
  const [payOpen, setPayOpen] = useState(false);
  const [prepayOpen, setPrepayOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteAck, setDeleteAck] = useState(false);
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const prepaymentsQuery = useQuery({
    queryKey: ["loan-prepayments", loan.id],
    queryFn: () => getLoanPrepayments(loan.id),
  });

  useEffect(() => {
    setTab("schedule");
    setPayOpen(false);
    setPrepayOpen(false);
    setCancelOpen(false);
    setDeleteOpen(false);
    setDeleteAck(false);
  }, [loan.id]);

  const active = loan.status === "active";
  const pendingInstallments = useMemo(
    () =>
      (schedule?.installments ?? [])
        .filter((installment) => installment.status === "pending")
        .sort((a, b) => a.number - b.number),
    [schedule],
  );
  const nextInstallment = pendingInstallments[0];
  const followingInstallment = pendingInstallments[1];
  const nextNumber = nextInstallment?.number ?? loan.paid_installments + 1;
  const currentNumber = loan.term_total > 0 ? Math.min(nextNumber, loan.term_total) : nextNumber;
  const paidPct =
    loan.term_total > 0 ? Math.round((loan.paid_installments / loan.term_total) * 100) : 0;
  const futureInterest = useMemo(() => {
    if (schedule?.installments?.length) {
      return schedule.installments
        .filter((installment) => installment.status === "pending")
        .reduce((sum, installment) => sum + installment.interest, 0);
    }
    return remainingInterest(loan.current_balance, loan.tna, loan.remaining_installments);
  }, [loan, schedule]);

  const selectTab = (key: TabKey) => {
    setTab(key);
    const index = TABS.findIndex((item) => item.key === key);
    tabRefs.current[index]?.focus();
  };

  const handleTabKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % TABS.length;
    if (event.key === "ArrowLeft") next = (index - 1 + TABS.length) % TABS.length;
    if (event.key === "Home") next = 0;
    if (event.key === "End") next = TABS.length - 1;
    setTab(TABS[next].key);
    tabRefs.current[next]?.focus();
  };

  const isUva = loan.unit === "UVA";
  const statusText = STATUS_LABEL[loan.status];
  const statusTone =
    loan.status === "active"
      ? "text-[var(--color-success-text)]"
      : loan.status === "canceled"
        ? "text-[var(--color-danger-text)]"
        : "text-[var(--text-tertiary)]";

  return (
    <section aria-label="Detalle del crédito" className="min-w-0">
      <div className="border-b border-[var(--border-color)] px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <TypeBadge type={loan.type} />
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-semibold ${statusTone}`}
              >
                <span
                  aria-hidden="true"
                  className={`h-1.5 w-1.5 rounded-full ${
                    loan.status === "active"
                      ? "bg-[var(--color-success)]"
                      : loan.status === "canceled"
                        ? "bg-[var(--color-danger)]"
                        : "bg-[var(--text-tertiary)]"
                  }`}
                />
                {statusText}
              </span>
              {loan.user_name && (
                <span className="text-xs text-[var(--text-tertiary)]">· {loan.user_name}</span>
              )}
            </div>
            <h2 className="mt-2 text-lg font-semibold text-[var(--text-primary)]">
              {typeLabel(loan.type)} · {loan.entity}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {isUva
                ? "Sistema francés · capital en UVAs actualizable por CER"
                : "Sistema francés · tasa fija en pesos"}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setPayOpen(true)}
              disabled={!active || isPayPending}
              className={`gnome-btn-secondary text-sm disabled:opacity-50 ${FOCUS_RING}`}
            >
              <SymbolicIcon name="check" size={14} />
              Registrar pago
            </button>
            <button
              type="button"
              onClick={() => setPrepayOpen(true)}
              disabled={!active}
              className={`gnome-btn-primary-strong text-sm disabled:opacity-50 ${FOCUS_RING}`}
            >
              <SymbolicIcon name="arrow-up-right" size={14} />
              Nuevo adelanto
            </button>
          </div>
        </div>
        {(payError || cancelError || deleteError) && (
          <p role="alert" className="mt-3 text-sm text-[var(--color-danger-text)]">
            {payError ?? cancelError ?? deleteError}
          </p>
        )}
      </div>

      <div className="grid gap-0 border-b border-[var(--border-color)] sm:grid-cols-2 xl:grid-cols-4">
        <SummaryItem
          label="Saldo de capital"
          value={formatLoanAmount(loan, loan.current_balance)}
          detail={
            isUva
              ? loan.current_balance_ars != null
                ? `${formatMoneyArs(loan.current_balance_ars)} · valor BCRA`
                : "Sin valuación UVA"
              : "Capital pendiente"
          }
        />
        <SummaryItem
          label="Valor de cuota"
          value={formatLoanAmount(loan, loan.payment)}
          detail={
            isUva
              ? loan.payment_ars
                ? `${formatMoneyArs(loan.payment_ars)} estimado`
                : "Sin valuación UVA"
              : "Cuota fija en pesos"
          }
        />
        <SummaryItem
          label="Tasa"
          value={`TNA ${formatPercent(loan.tna)}`}
          detail={`TEA ${formatPercent(loan.tea)} · tasa efectiva anual`}
        />
        <div className="border-t border-[var(--border-color)] px-4 py-3 sm:border-l sm:border-t-0 xl:px-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
            Plazo
          </p>
          <p className="mt-1 text-base font-semibold text-[var(--text-primary)] tabular-nums">
            {currentNumber} / {loan.term_total}
          </p>
          <p className="text-xs text-[var(--text-secondary)]">
            {loan.remaining_installments} cuotas restantes
          </p>
          <progress
            className="loan-progress mt-2 w-full"
            value={paidPct}
            max={100}
            aria-label="Avance del crédito"
          />
        </div>
      </div>

      {isUva && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-color)] bg-[var(--color-primary)]/5 px-4 py-2.5 sm:px-5">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
              Valor UVA BCRA
            </span>
            <span className="text-sm font-bold text-[var(--text-primary)] tabular-nums">
              {loan.uva_value ? formatMoneyArs(loan.uva_value) : "Sin valor"}
            </span>
            <span className="text-xs text-[var(--text-secondary)]">
              {loan.uva_date ? `${formatDateNumeric(loan.uva_date)} · serie 7913` : "No disponible"}
            </span>
          </div>
          <p className="text-xs text-[var(--text-tertiary)]">
            Se usa para estimar las próximas 5 cuotas. Si la consulta falla, se usa el último valor
            guardado.
          </p>
        </div>
      )}

      <div
        role="tablist"
        aria-label="Detalle del crédito"
        className="flex gap-1 overflow-x-auto border-b border-[var(--border-color)] px-2 pt-2 sm:px-4"
      >
        {TABS.map((item, index) => {
          const selected = tab === item.key;
          return (
            <button
              key={item.key}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              id={`loan-tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`loan-panel-${item.key}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(item.key)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
              className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${FOCUS_RING} ${
                selected
                  ? "border-[var(--color-primary-strong)] text-[var(--text-primary)]"
                  : "border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      <div
        id={`loan-panel-${tab}`}
        role="tabpanel"
        aria-labelledby={`loan-tab-${tab}`}
        tabIndex={0}
        className="px-4 py-4 focus:outline-none sm:px-5"
      >
        {tab === "schedule" && (
          <LoanScheduleView
            loan={loan}
            schedule={schedule}
            isLoading={isScheduleLoading}
            isError={isScheduleError}
            onRetry={onRetrySchedule}
            onEditNext={onEditNextInstallment}
            isEditNextPending={isEditNextPending}
            editNextError={editNextError}
          />
        )}
        {tab === "projection" && <LoanProjection loan={loan} />}
        {tab === "prepayments" && (
          <LoanPrepaymentsTab
            loan={loan}
            prepayments={prepaymentsQuery.data ?? []}
            isLoading={prepaymentsQuery.isLoading}
            isError={prepaymentsQuery.isError}
            onRetry={() => void prepaymentsQuery.refetch()}
            onRegister={() => setPrepayOpen(true)}
            canRegister={active}
            onEdit={onUpdatePrepayment}
            isEditPending={isUpdatePrepaymentPending}
            editError={updatePrepaymentError}
            onDelete={onDeletePrepayment}
            isDeletePending={isDeletePrepaymentPending}
            deleteError={deletePrepaymentError}
          />
        )}
        {tab === "data" && (
          <LoanData
            loan={loan}
            onCancel={() => setCancelOpen(true)}
            isCancelPending={isCancelPending}
            onDelete={() => {
              setDeleteAck(false);
              setDeleteOpen(true);
            }}
            isDeletePending={isDeletePending}
          />
        )}
      </div>

      <ConfirmDialog
        isOpen={payOpen}
        title="Registrar pago"
        message={
          nextInstallment
            ? `¿Marcar como pagada la cuota ${nextInstallment.number} del ${formatDateNumeric(
                nextInstallment.due_date,
              )} por ${formatLoanAmount(loan, nextInstallment.amount)}?`
            : `¿Marcar como pagada la cuota ${nextNumber}?`
        }
        confirmLabel="Marcar pagada"
        variant="primary"
        pending={isPayPending}
        onCancel={() => setPayOpen(false)}
        onConfirm={() => {
          void onPay(nextNumber)
            .then(() => setPayOpen(false))
            .catch(() => {
              /* The page renders the error above. */
            });
        }}
      />

      <ConfirmDialog
        isOpen={cancelOpen}
        title="Marcar crédito como cancelado"
        message="Se marcarán todas las cuotas pendientes como canceladas. Las cuotas pagadas no se modifican."
        confirmLabel="Cancelar crédito"
        pending={isCancelPending}
        onCancel={() => setCancelOpen(false)}
        onConfirm={() => {
          void onCancel()
            .then(() => setCancelOpen(false))
            .catch(() => {
              /* The page renders the error above. */
            });
        }}
      />

      <Dialog
        isOpen={deleteOpen}
        onClose={() => {
          if (!isDeletePending) setDeleteOpen(false);
        }}
        title="Eliminar crédito"
        description={`${typeLabel(loan.type)} · ${loan.entity}`}
        size="md"
        closeLabel="Cerrar confirmación de eliminación"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteOpen(false)}
              disabled={isDeletePending}
              className="gnome-btn-secondary text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                void onDelete()
                  .then(() => setDeleteOpen(false))
                  .catch(() => {
                    /* The page renders the error above. */
                  });
              }}
              disabled={!deleteAck || isDeletePending}
              className="gnome-btn-danger text-sm disabled:opacity-50"
            >
              {isDeletePending ? "Eliminando…" : "Eliminar crédito"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          {deleteError && (
            <p
              role="alert"
              className="rounded-lg border border-[var(--color-danger)]/30 bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-danger-text)]"
            >
              {deleteError}
            </p>
          )}
          <p className="text-sm font-medium text-[var(--color-danger-text)]">
            Esta acción es permanente y no se puede deshacer.
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            Se eliminarán el cronograma, todas las cuotas (incluidas las pagas), los adelantos de
            capital y las instantáneas del crédito.
          </p>
          {(loan.paid_installments > 0 || (prepaymentsQuery.data?.length ?? 0) > 0) && (
            <p className="rounded-lg border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-3 py-2 text-xs text-[var(--color-warning-text)]">
              Este crédito tiene {loan.paid_installments} cuota
              {loan.paid_installments === 1 ? "" : "s"} paga
              {loan.paid_installments === 1 ? "" : "s"} y {prepaymentsQuery.data?.length ?? 0}{" "}
              adelanto{prepaymentsQuery.data?.length === 1 ? "" : "s"} registrado
              {prepaymentsQuery.data?.length === 1 ? "" : "s"}. También se van a borrar, y los
              adelantos dejarán de contar en el 20% de Presupuesto.
            </p>
          )}
          <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-color)] px-3 py-2.5">
            <input
              type="checkbox"
              checked={deleteAck}
              onChange={(event) => setDeleteAck(event.target.checked)}
              className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-[var(--border-color)]"
            />
            <span className="text-xs text-[var(--text-secondary)]">
              Entiendo que se borran también las cuotas pagas, los adelantos y el historial de este
              crédito.
            </span>
          </label>
        </div>
      </Dialog>

      <LoanPrepaymentModal
        isOpen={prepayOpen}
        onClose={() => setPrepayOpen(false)}
        loan={loan}
        futureInterest={futureInterest}
        nextInstallment={nextInstallment}
        followingInstallment={followingInstallment}
        onConfirm={onConfirmPrepayment}
        isPending={isPrepayPending}
        error={prepayError}
      />
    </section>
  );
}

function SummaryItem({ label, value, detail }: { label: string; value: string; detail: string }) {
  return (
    <div className="border-t border-[var(--border-color)] px-4 py-3 first:border-t-0 sm:border-l sm:border-t-0 sm:first:border-l-0 xl:px-5">
      <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
        {label}
      </p>
      <p className="mt-1 text-base font-semibold text-[var(--text-primary)] tabular-nums">
        {value}
      </p>
      <p className="text-xs text-[var(--text-secondary)]">{detail}</p>
    </div>
  );
}

function TypeBadge({ type }: { type: Loan["type"] }) {
  const dot =
    type === "hipotecario"
      ? "bg-[var(--color-primary)]"
      : type === "prendario"
        ? "bg-[var(--gnome-purple-3)]"
        : "bg-[var(--gnome-orange-3)]";
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-color)] bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-semibold text-[var(--text-secondary)]">
      <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${dot}`} />
      {typeLabel(type)}
    </span>
  );
}

function LoanData({
  loan,
  onCancel,
  isCancelPending,
  onDelete,
  isDeletePending,
}: {
  loan: Loan;
  onCancel: () => void;
  isCancelPending: boolean;
  onDelete: () => void;
  isDeletePending: boolean;
}) {
  const isUva = loan.unit === "UVA";
  const items: [string, string][] = [
    ["Tipo", typeLabel(loan.type)],
    ["Entidad", loan.entity],
    ["Moneda / indexación", isUva ? "UVA (CER)" : "ARS"],
    ["Sistema", "Francés"],
    ["TNA", formatPercent(loan.tna)],
    ["TEA", formatPercent(loan.tea)],
    ["Monto original", loan.principal != null ? formatLoanAmount(loan, loan.principal) : "—"],
    ["Saldo actual", formatLoanAmount(loan, loan.current_balance)],
    ["Cuotas pagadas", String(loan.paid_installments)],
    ["Cuotas restantes", String(loan.remaining_installments)],
    ["Próximo vencimiento", formatDateNumeric(loan.next_due_date)],
    ["Comisión por adelanto de capital", formatPercent(loan.fee_rate * 100)],
    ["Fuente UVA", isUva ? "BCRA · serie 7913" : "No aplica"],
    ["Estado", STATUS_LABEL[loan.status]],
  ];

  return (
    <div>
      <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {items.map(([label, value]) => (
          <div key={label} className="rounded-lg border border-[var(--border-color)] px-3 py-2">
            <dt className="text-xs font-medium text-[var(--text-tertiary)]">{label}</dt>
            <dd className="mt-0.5 text-sm font-semibold text-[var(--text-primary)] tabular-nums">
              {value}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-xs text-[var(--text-tertiary)]">
          {isUva
            ? "En un crédito UVA, el capital se expresa en UVAs y se actualiza por CER. La cuota en UVAs es la que se recalcula al hacer un adelanto de capital."
            : "En un crédito a tasa fija en pesos, la cuota se recalcula en pesos al hacer un adelanto de capital."}
        </p>
        <div className="flex flex-wrap gap-2">
          {loan.status === "active" && (
            <button
              type="button"
              onClick={onCancel}
              disabled={isCancelPending || isDeletePending}
              className={`gnome-btn-outline-danger text-sm disabled:opacity-50 ${FOCUS_RING}`}
            >
              Marcar como cancelado
            </button>
          )}
          <button
            type="button"
            onClick={onDelete}
            disabled={isDeletePending}
            className={`gnome-btn-outline-danger text-sm disabled:opacity-50 ${FOCUS_RING}`}
          >
            <SymbolicIcon name="trash" size={14} />
            Eliminar crédito
          </button>
        </div>
      </div>
    </div>
  );
}
