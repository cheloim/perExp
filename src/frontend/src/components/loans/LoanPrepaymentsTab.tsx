import { useState } from "react";
import type { Loan, LoanPrepayment, LoanPrepaymentUpdate } from "../../types/loans";
import Dialog from "../ui/Dialog";
import SymbolicIcon from "../SymbolicIcon";
import QueryState from "../ui/QueryState";
import { SkeletonCard } from "../ui/Skeleton";
import LoanPrepaymentEditModal from "./LoanPrepaymentEditModal";
import { formatDateNumeric, formatLoanAmount, formatMoneyArs } from "./loanMath";

interface LoanPrepaymentsTabProps {
  loan: Loan;
  prepayments: LoanPrepayment[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRegister: () => void;
  canRegister?: boolean;
  onEdit?: (prepaymentId: number, data: LoanPrepaymentUpdate) => Promise<unknown>;
  isEditPending?: boolean;
  editError?: string | null;
  onDelete?: (prepaymentId: number) => Promise<unknown>;
  isDeletePending?: boolean;
  deleteError?: string | null;
}

const STRATEGY_LABEL: Record<string, string> = {
  reduce_installment: "Reducir cuota",
  reduce_term: "Reducir plazo",
};

export default function LoanPrepaymentsTab({
  loan,
  prepayments,
  isLoading,
  isError,
  onRetry,
  onRegister,
  canRegister = true,
  onEdit,
  isEditPending = false,
  editError = null,
  onDelete,
  isDeletePending = false,
  deleteError = null,
}: LoanPrepaymentsTabProps) {
  const [selected, setSelected] = useState<LoanPrepayment | null>(null);
  const [editTarget, setEditTarget] = useState<LoanPrepayment | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<LoanPrepayment | null>(null);
  const [deleteAck, setDeleteAck] = useState(false);
  const isUva = loan.unit === "UVA";

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-primary)]">Adelantos de capital</h3>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Historial de los adelantos registrados en este crédito.
          </p>
        </div>
        <button
          type="button"
          onClick={onRegister}
          disabled={!canRegister}
          className="gnome-btn-primary-strong text-sm disabled:opacity-50"
        >
          Nuevo adelanto
        </button>
      </div>

      <QueryState
        isLoading={isLoading}
        isError={isError}
        hasData={prepayments.length > 0}
        onRetry={onRetry}
        errorMessage="No pudimos cargar los adelantos."
        skeleton={<SkeletonCard lines={6} />}
        isEmpty={prepayments.length === 0}
        emptyTitle="Sin adelantos registrados"
        emptyDescription="Cuando registres un adelanto de capital, vas a poder verlo acá con su fecha, monto y comisión."
        emptyAction={canRegister ? { label: "Registrar adelanto", onClick: onRegister } : undefined}
      >
        <div className="overflow-x-auto rounded-lg border border-[var(--border-color)]">
          <table className="w-full min-w-[680px] border-collapse text-sm">
            <caption className="sr-only">Adelantos de capital de {loan.entity}</caption>
            <thead className="bg-[var(--color-base-alt)] text-xs uppercase tracking-wider text-[var(--text-tertiary)]">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Fecha
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Monto
                </th>
                {isUva && (
                  <th scope="col" className="px-3 py-2 text-right font-medium">
                    Equivalente ARS
                  </th>
                )}
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Comisión
                </th>
                <th scope="col" className="px-3 py-2 text-left font-medium">
                  Estrategia
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  Acciones
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {prepayments.map((prepayment) => (
                <tr key={prepayment.id}>
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatDateNumeric(prepayment.date)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatLoanAmount(loan, prepayment.amount)}
                  </td>
                  {isUva && (
                    <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                      {prepayment.amount_ars != null ? formatMoneyArs(prepayment.amount_ars) : "—"}
                    </td>
                  )}
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums">
                    {formatMoneyArs(prepayment.fee)}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-[var(--text-secondary)]">
                    {STRATEGY_LABEL[prepayment.strategy] ?? prepayment.strategy}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1">
                      <button
                        type="button"
                        onClick={() => setSelected(prepayment)}
                        aria-label={`Ver detalle del adelanto del ${formatDateNumeric(
                          prepayment.date,
                        )}`}
                        className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
                      >
                        Ver detalle
                      </button>
                      {onEdit && (
                        <button
                          type="button"
                          onClick={() => setEditTarget(prepayment)}
                          aria-label={`Editar adelanto del ${formatDateNumeric(prepayment.date)}`}
                          title="Editar adelanto"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-primary)]/10 hover:text-[var(--color-primary-strong)]"
                        >
                          <SymbolicIcon name="pencil" size={13} />
                        </button>
                      )}
                      {onDelete && (
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteAck(false);
                            setDeleteTarget(prepayment);
                          }}
                          aria-label={`Eliminar adelanto del ${formatDateNumeric(prepayment.date)}`}
                          title="Eliminar adelanto"
                          className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-danger)]/10 hover:text-[var(--color-danger-text)]"
                        >
                          <SymbolicIcon name="trash" size={13} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </QueryState>

      <Dialog
        isOpen={selected != null}
        onClose={() => setSelected(null)}
        title={
          selected ? `Adelanto del ${formatDateNumeric(selected.date)}` : "Detalle del adelanto"
        }
        description="Adelanto de capital"
        size="md"
      >
        {selected && <PrepaymentDetail loan={loan} prepayment={selected} />}
      </Dialog>

      <LoanPrepaymentEditModal
        isOpen={editTarget != null}
        onClose={() => setEditTarget(null)}
        loan={loan}
        prepayment={editTarget}
        onSubmit={(data) => {
          if (!editTarget || !onEdit) return Promise.resolve();
          return onEdit(editTarget.id, data);
        }}
        isPending={isEditPending}
        error={editError}
      />

      <Dialog
        isOpen={deleteTarget != null}
        onClose={() => {
          if (!isDeletePending) setDeleteTarget(null);
        }}
        title="Eliminar adelanto de capital"
        description={
          deleteTarget
            ? `Adelanto del ${formatDateNumeric(deleteTarget.date)} por ${formatLoanAmount(
                loan,
                deleteTarget.amount,
              )}`
            : undefined
        }
        size="md"
        closeLabel="Cerrar confirmación de eliminación de adelanto"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={() => setDeleteTarget(null)}
              disabled={isDeletePending}
              className="gnome-btn-secondary text-sm disabled:opacity-50"
            >
              Cancelar
            </button>
            <button
              type="button"
              onClick={() => {
                if (!deleteTarget || !onDelete) return;
                void onDelete(deleteTarget.id)
                  .then(() => setDeleteTarget(null))
                  .catch(() => {
                    /* The parent renders the request error. */
                  });
              }}
              disabled={!deleteAck || isDeletePending}
              className="gnome-btn-danger text-sm disabled:opacity-50"
            >
              {isDeletePending ? "Eliminando…" : "Eliminar adelanto"}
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
            El saldo y el cronograma del crédito se recalculan. Esta acción no se puede deshacer.
          </p>
          <p className="text-sm text-[var(--text-secondary)]">
            Si hay cuotas pagas u otros adelantos posteriores, se vuelven a aplicar sobre el nuevo
            cronograma. Si este adelanto había cerrado el crédito, vuelve a quedar activo.
          </p>
          <label className="flex min-h-11 cursor-pointer items-start gap-2 rounded-lg border border-[var(--border-color)] px-3 py-2.5">
            <input
              type="checkbox"
              checked={deleteAck}
              onChange={(event) => setDeleteAck(event.target.checked)}
              className="mt-0.5 h-4 w-4 flex-shrink-0 rounded border-[var(--border-color)]"
            />
            <span className="text-xs text-[var(--text-secondary)]">
              Entiendo que se recalcula el saldo, el cronograma y los adelantos posteriores.
            </span>
          </label>
        </div>
      </Dialog>
    </div>
  );
}

function PrepaymentDetail({ loan, prepayment }: { loan: Loan; prepayment: LoanPrepayment }) {
  const isUva = loan.unit === "UVA";
  const amountArs = prepayment.amount_ars;
  const total = amountArs != null ? amountArs + prepayment.fee : null;

  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      <DetailItem label="Fecha efectiva" value={formatDateNumeric(prepayment.date)} />
      <DetailItem
        label="Estrategia"
        value={STRATEGY_LABEL[prepayment.strategy] ?? prepayment.strategy}
      />
      <DetailItem
        label="Monto aplicado a capital"
        value={formatLoanAmount(loan, prepayment.amount)}
      />
      {isUva && (
        <DetailItem
          label="Equivalente en ARS"
          value={amountArs != null ? formatMoneyArs(amountArs) : "—"}
        />
      )}
      <DetailItem label="Comisión" value={formatMoneyArs(prepayment.fee)} />
      <DetailItem label="Total desembolsado" value={total != null ? formatMoneyArs(total) : "—"} />
      {prepayment.created_at && (
        <DetailItem
          label="Registrado"
          value={formatDateNumeric(prepayment.created_at.slice(0, 10))}
        />
      )}
      {prepayment.notes && (
        <div className="col-span-2">
          <dt className="text-xs text-[var(--text-tertiary)]">Notas</dt>
          <dd className="mt-0.5 whitespace-pre-wrap text-sm text-[var(--text-primary)]">
            {prepayment.notes}
          </dd>
        </div>
      )}
    </dl>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-xs text-[var(--text-tertiary)]">{label}</dt>
      <dd className="mt-0.5 font-semibold text-[var(--text-primary)] tabular-nums">{value}</dd>
    </div>
  );
}
