import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelLoan,
  createLoan,
  createPrepayment,
  deleteLoan,
  deletePrepayment,
  getLoanSchedule,
  getLoans,
  loanErrorMessage,
  payInstallment,
  updateNextInstallment,
  updatePrepayment,
} from "../api/loans";
import type { LoanCreate, LoanPrepaymentCreate, LoanPrepaymentUpdate } from "../types/loans";
import LoanDetail from "../components/loans/LoanDetail";
import LoanFormModal from "../components/loans/LoanFormModal";
import LoanListPanel from "../components/loans/LoanListPanel";
import SymbolicIcon from "../components/SymbolicIcon";
import EmptyState from "../components/ui/EmptyState";
import PageState from "../components/ui/PageState";
import { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import {
  formatLoanAmount,
  formatMoneyArs,
  formatMonthYear,
  formatUva,
  loanBalanceArs,
  loanPaymentArs,
} from "../components/loans/loanMath";

const EMPTY_LOANS: never[] = [];

export default function LoansPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [payError, setPayError] = useState<string | null>(null);
  const [prepayError, setPrepayError] = useState<string | null>(null);
  const [editNextError, setEditNextError] = useState<string | null>(null);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [prepaymentEditError, setPrepaymentEditError] = useState<string | null>(null);
  const [prepaymentDeleteError, setPrepaymentDeleteError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const loansQuery = useQuery({
    queryKey: ["loans"],
    queryFn: () => getLoans(),
  });
  const loans = loansQuery.data ?? EMPTY_LOANS;

  const activeLoans = useMemo(() => loans.filter((loan) => loan.status === "active"), [loans]);
  const closedLoans = useMemo(() => loans.filter((loan) => loan.status !== "active"), [loans]);
  const visibleLoans = showClosed ? closedLoans : activeLoans;
  const selectedLoan =
    visibleLoans.find((loan) => loan.id === selectedId) ?? visibleLoans[0] ?? null;
  const selectedLoanId = selectedLoan?.id ?? null;

  const scheduleQuery = useQuery({
    queryKey: ["loan-schedule", selectedLoanId],
    queryFn: () => getLoanSchedule(selectedLoanId as number),
    enabled: selectedLoanId != null,
  });

  useEffect(() => {
    setPayError(null);
    setPrepayError(null);
    setEditNextError(null);
    setCancelError(null);
    setDeleteError(null);
    setPrepaymentEditError(null);
    setPrepaymentDeleteError(null);
  }, [selectedLoanId]);

  useEffect(() => {
    if (!successMessage) return;
    const timer = window.setTimeout(() => setSuccessMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [successMessage]);

  const invalidateLoans = () => {
    queryClient.invalidateQueries({ queryKey: ["loans"] });
    queryClient.invalidateQueries({ queryKey: ["loan-schedule"] });
    queryClient.invalidateQueries({ queryKey: ["loan-projection"] });
    queryClient.invalidateQueries({ queryKey: ["loan-prepayments"] });
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["budget-overview"] });
    queryClient.invalidateQueries({ queryKey: ["budget-summary"] });
    queryClient.invalidateQueries({ queryKey: ["budget-groups"] });
    queryClient.invalidateQueries({ queryKey: ["budget-suggestions"] });
  };

  const createMutation = useMutation({
    mutationFn: (data: LoanCreate) => createLoan(data),
    onMutate: () => setCreateError(null),
    onSuccess: (loan) => {
      invalidateLoans();
      setShowClosed(false);
      setSelectedId(loan.id);
      setFormOpen(false);
      setSuccessMessage("Crédito creado. Ya podés revisar el cronograma futuro.");
    },
    onError: (error) => setCreateError(loanErrorMessage(error, "No pudimos crear el crédito.")),
  });

  const payMutation = useMutation({
    mutationFn: ({ id, number }: { id: number; number: number }) => payInstallment(id, number),
    onMutate: () => setPayError(null),
    onSuccess: () => {
      invalidateLoans();
      setSuccessMessage("Cuota marcada como pagada.");
    },
    onError: (error) =>
      setPayError(loanErrorMessage(error, "No pudimos registrar el pago de la cuota.")),
  });

  const editNextMutation = useMutation({
    mutationFn: ({ id, amount }: { id: number; amount: number }) =>
      updateNextInstallment(id, amount),
    onMutate: () => setEditNextError(null),
    onSuccess: () => {
      invalidateLoans();
      setSuccessMessage(
        "Próxima cuota actualizada. Las cuotas siguientes se recalcularon sobre el nuevo saldo.",
      );
    },
    onError: (error) =>
      setEditNextError(loanErrorMessage(error, "No pudimos actualizar la próxima cuota.")),
  });

  const prepayMutation = useMutation({
    mutationFn: ({ id, data }: { id: number; data: LoanPrepaymentCreate }) =>
      createPrepayment(id, data),
    onMutate: () => setPrepayError(null),
    onSuccess: (result) => {
      invalidateLoans();
      const impact = result.prepayment.impact;
      if (!impact) {
        setSuccessMessage("Adelanto registrado.");
        return;
      }
      const annulled = impact.remaining_installments_before - impact.remaining_installments_after;
      const savedValue = impact.interest_saved_next_period;
      const saved = formatLoanAmount(result.loan, savedValue);
      const savedArs =
        result.loan.unit === "UVA" && impact.uva_value
          ? ` (${formatMoneyArs(savedValue * impact.uva_value)})`
          : "";
      setSuccessMessage(
        result.prepayment.strategy === "reduce_term"
          ? `Adelanto registrado. Se anularon ${annulled} cuota${annulled === 1 ? "" : "s"}; el interés del próximo período baja ${saved}${savedArs}.`
          : `Adelanto registrado. La cuota baja; el interés del próximo período baja ${saved}${savedArs}.`,
      );
    },
    onError: (error) =>
      setPrepayError(loanErrorMessage(error, "No pudimos registrar el adelanto.")),
  });

  const cancelMutation = useMutation({
    mutationFn: (id: number) => cancelLoan(id),
    onMutate: () => setCancelError(null),
    onSuccess: () => {
      invalidateLoans();
      setSuccessMessage("El crédito quedó marcado como cancelado.");
    },
    onError: (error) => setCancelError(loanErrorMessage(error, "No pudimos cancelar el crédito.")),
  });

  const updatePrepaymentMutation = useMutation({
    mutationFn: ({
      loanId,
      prepaymentId,
      data,
    }: {
      loanId: number;
      prepaymentId: number;
      data: LoanPrepaymentUpdate;
    }) => updatePrepayment(loanId, prepaymentId, data),
    onMutate: () => setPrepaymentEditError(null),
    onSuccess: () => {
      invalidateLoans();
      setSuccessMessage("Adelanto actualizado. Se recalcularon el saldo y el cronograma.");
    },
    onError: (error) =>
      setPrepaymentEditError(loanErrorMessage(error, "No pudimos actualizar el adelanto.")),
  });

  const deletePrepaymentMutation = useMutation({
    mutationFn: ({ loanId, prepaymentId }: { loanId: number; prepaymentId: number }) =>
      deletePrepayment(loanId, prepaymentId),
    onMutate: () => setPrepaymentDeleteError(null),
    onSuccess: () => {
      invalidateLoans();
      setSuccessMessage("Adelanto eliminado. Se recalcularon el saldo y el cronograma.");
    },
    onError: (error) =>
      setPrepaymentDeleteError(loanErrorMessage(error, "No pudimos eliminar el adelanto.")),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => deleteLoan(id),
    onMutate: () => setDeleteError(null),
    onSuccess: () => {
      setSelectedId(null);
      invalidateLoans();
      setSuccessMessage("Crédito eliminado definitivamente.");
    },
    onError: (error) => setDeleteError(loanErrorMessage(error, "No pudimos eliminar el crédito.")),
  });

  const kpis = useMemo(() => {
    let debt = 0;
    let missingValuation = 0;
    let nextPayments = 0;
    let uvaBalance = 0;
    let uvaBalanceArs = 0;

    for (const loan of activeLoans) {
      const balanceArs = loanBalanceArs(loan);
      if (balanceArs == null) missingValuation += 1;
      else debt += balanceArs;

      const paymentArs = loanPaymentArs(loan);
      if (paymentArs != null) nextPayments += paymentArs;

      if (loan.unit === "UVA") {
        uvaBalance += loan.current_balance;
        if (loan.current_balance_ars != null) uvaBalanceArs += loan.current_balance_ars;
      }
    }

    const nextDueLoan = [...activeLoans].sort((a, b) =>
      a.next_due_date.localeCompare(b.next_due_date),
    )[0];

    return {
      debt,
      missingValuation,
      nextPayments,
      uvaBalance,
      uvaBalanceArs,
      nextDueLoan,
    };
  }, [activeLoans]);

  const openForm = () => {
    setCreateError(null);
    setFormOpen(true);
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--text-primary)]">Créditos</h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Hipotecarios, prendarios y personales. Saldo, cuotas y adelantos de capital en un solo
            lugar.
          </p>
        </div>
        <button type="button" onClick={openForm} className="gnome-btn-primary-strong text-sm">
          <span aria-hidden="true" className="text-base leading-none">
            +
          </span>
          Nuevo crédito
        </button>
      </div>

      {successMessage && (
        <div
          role="status"
          className="rounded-lg border border-[var(--color-success)]/30 bg-[var(--color-success)]/10 px-4 py-2 text-sm text-[var(--color-success-text)]"
        >
          {successMessage}
        </div>
      )}

      {loansQuery.isLoading && loans.length === 0 ? (
        <PageState
          state="loading"
          skeleton={
            <div className="space-y-5">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                {Array.from({ length: 3 }).map((_, index) => (
                  <SkeletonCard key={index} lines={2} />
                ))}
              </div>
              <div className="grid gap-4 xl:grid-cols-[330px_minmax(0,1fr)]">
                <SkeletonCard lines={8} />
                <SkeletonCard lines={10} />
              </div>
            </div>
          }
        />
      ) : loansQuery.isError && loans.length === 0 ? (
        <PageState
          state="error"
          onRetry={loansQuery.refetch}
          errorMessage="No pudimos cargar los créditos."
        />
      ) : loans.length === 0 ? (
        <PageState
          state="empty"
          emptyTitle="Sin créditos registrados"
          emptyDescription="Cargá tu primer crédito para seguir saldo, cuotas y adelantos de capital."
          emptyAction={{ label: "Cargar mi primer crédito", onClick: openForm }}
        />
      ) : (
        <PageState state="success" className="space-y-5">
          {loansQuery.isError && (
            <QueryErrorBanner
              message="No pudimos actualizar los créditos. Mostramos los últimos datos disponibles."
              onRetry={loansQuery.refetch}
            />
          )}

          <section
            aria-label="Resumen de créditos"
            className="grid grid-cols-2 gap-3 lg:grid-cols-3"
          >
            <KpiCard
              icon="bank"
              iconClass="bg-[var(--color-primary)]/10 text-[var(--color-primary-strong)]"
              label="Deuda total"
              value={formatMoneyArs(kpis.debt)}
              detail={`${activeLoans.length} créditos activos${
                kpis.uvaBalanceArs > 0 ? ` · ${formatMoneyArs(kpis.uvaBalanceArs)} en UVA` : ""
              }`}
            />
            <KpiCard
              icon="installments"
              iconClass="bg-[var(--gnome-orange-3)]/10 text-[var(--gnome-orange-5)]"
              label="Próximas cuotas"
              value={formatMoneyArs(kpis.nextPayments)}
              detail={
                kpis.nextDueLoan
                  ? `${formatMonthYear(kpis.nextDueLoan.next_due_date)} · ${activeLoans.length} vencimientos`
                  : "Sin vencimientos"
              }
            />
            <KpiCard
              icon="cash"
              iconClass="bg-[var(--color-success)]/10 text-[var(--color-success-text)]"
              label="Saldo en UVA"
              value={formatUva(kpis.uvaBalance)}
              detail={
                kpis.uvaBalance > 0
                  ? `${formatMoneyArs(kpis.uvaBalanceArs)} al valor BCRA`
                  : "Sin créditos UVA"
              }
              small
              className="col-span-2 lg:col-span-1"
            />
          </section>

          {kpis.missingValuation > 0 && (
            <p className="text-xs text-[var(--color-warning-text)]">
              {kpis.missingValuation} crédito
              {kpis.missingValuation === 1 ? "" : "s"} en UVA sin valuación disponible; la deuda
              total no los incluye.
            </p>
          )}

          <div className="grid items-start gap-4 xl:grid-cols-[330px_minmax(0,1fr)]">
            <LoanListPanel
              loans={visibleLoans}
              selectedId={selectedLoanId}
              onSelect={setSelectedId}
              showClosed={showClosed}
              onToggleClosed={() => setShowClosed((current) => !current)}
              closedCount={closedLoans.length}
            />

            {selectedLoan ? (
              <div className="card min-w-0 overflow-hidden">
                <LoanDetail
                  loan={selectedLoan}
                  schedule={scheduleQuery.data}
                  isScheduleLoading={scheduleQuery.isLoading}
                  isScheduleError={scheduleQuery.isError}
                  onRetrySchedule={() => {
                    void scheduleQuery.refetch();
                  }}
                  onPay={(number) => payMutation.mutateAsync({ id: selectedLoan.id, number })}
                  isPayPending={payMutation.isPending}
                  payError={payError}
                  onConfirmPrepayment={(data) =>
                    prepayMutation.mutateAsync({ id: selectedLoan.id, data })
                  }
                  isPrepayPending={prepayMutation.isPending}
                  prepayError={prepayError}
                  onEditNextInstallment={(amount) =>
                    editNextMutation.mutateAsync({ id: selectedLoan.id, amount })
                  }
                  isEditNextPending={editNextMutation.isPending}
                  editNextError={editNextError}
                  onCancel={() => cancelMutation.mutateAsync(selectedLoan.id)}
                  isCancelPending={cancelMutation.isPending}
                  cancelError={cancelError}
                  onDelete={() => deleteMutation.mutateAsync(selectedLoan.id)}
                  isDeletePending={deleteMutation.isPending}
                  deleteError={deleteError}
                  onUpdatePrepayment={(prepaymentId, data) =>
                    updatePrepaymentMutation.mutateAsync({
                      loanId: selectedLoan.id,
                      prepaymentId,
                      data,
                    })
                  }
                  isUpdatePrepaymentPending={updatePrepaymentMutation.isPending}
                  updatePrepaymentError={prepaymentEditError}
                  onDeletePrepayment={(prepaymentId) =>
                    deletePrepaymentMutation.mutateAsync({
                      loanId: selectedLoan.id,
                      prepaymentId,
                    })
                  }
                  isDeletePrepaymentPending={deletePrepaymentMutation.isPending}
                  deletePrepaymentError={prepaymentDeleteError}
                />
              </div>
            ) : (
              <div className="card">
                <EmptyState
                  title={showClosed ? "Sin créditos cerrados" : "Sin créditos activos"}
                  description={
                    showClosed
                      ? "Los créditos cancelados o finalizados aparecerán acá."
                      : "Podés cargar uno nuevo o revisar los créditos cerrados."
                  }
                  action={
                    showClosed
                      ? { label: "Ver activos", onClick: () => setShowClosed(false) }
                      : { label: "Cargar un crédito", onClick: openForm }
                  }
                />
              </div>
            )}
          </div>
        </PageState>
      )}

      <LoanFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        onSubmit={(data) => createMutation.mutateAsync(data)}
        isSaving={createMutation.isPending}
        error={createError}
      />
    </div>
  );
}

function KpiCard({
  icon,
  iconClass,
  label,
  value,
  detail,
  small = false,
  className = "",
}: {
  icon: "bank" | "installments" | "chart-bar" | "cash";
  iconClass: string;
  label: string;
  value: string;
  detail: string;
  small?: boolean;
  className?: string;
}) {
  return (
    <article className={`card min-w-0 p-4 ${className}`}>
      <div className="flex items-center gap-2">
        <span
          aria-hidden="true"
          className={`flex h-8 w-8 items-center justify-center rounded-lg ${iconClass}`}
        >
          <SymbolicIcon name={icon} size={16} />
        </span>
        <span className="text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
          {label}
        </span>
      </div>
      <p
        className={`mt-2 truncate font-bold tracking-tight text-[var(--text-primary)] tabular-nums ${
          small ? "text-lg" : "text-xl"
        }`}
      >
        {value}
      </p>
      <p className="mt-0.5 truncate text-xs text-[var(--text-secondary)]">{detail}</p>
    </article>
  );
}
