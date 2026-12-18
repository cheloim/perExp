import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  getBudgetEvents,
  getBudgetOverview,
  getBudgetSuggestions,
  getCategories,
} from "../api/client";
import type { BudgetEvent, BudgetOverviewResponse } from "../types";
import { formatMoney } from "../utils/format";
import { formatMonth } from "../utils/period";
import { usePeriod } from "../hooks/usePeriod";
import PageHeader from "../components/ui/PageHeader";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import Skeleton, { SkeletonCard } from "../components/ui/Skeleton";
import EmptyState from "../components/ui/EmptyState";
import ActionMenu from "../components/ui/ActionMenu";
import PeriodNavigator from "../components/PeriodNavigator";
import SymbolicIcon from "../components/SymbolicIcon";
import { ConfirmDialog } from "../components/ConfirmDialog";
import BudgetGroupCards from "../components/budget/BudgetGroupCards";
import BudgetCategoryList from "../components/budget/BudgetCategoryList";
import BudgetSecondarySuggestions from "../components/budget/BudgetSecondarySuggestions";
import BudgetHelpPanel from "../components/budget/BudgetHelpPanel";
import CategoryPanel from "../components/budget/CategoryPanel";
import PlanEditorDialog from "../components/budget/PlanEditorDialog";
import SavingsPanel from "../components/budget/SavingsPanel";
import {
  EventCard,
  EventSidePanel,
  LinkExpensesModal,
  NewEventModal,
  useDeleteBudgetEvent,
} from "../components/budget/BudgetEvents";
import {
  expensePercentage,
  flattenBudgetCategories,
  formatPercentage,
  normalizeBudgetGroups,
  savingsPercentage,
} from "../components/budget/utils";

export {
  BudgetStatusBadge,
  budgetStatusForPct,
  budgetStatusFromBackend,
} from "../components/budget/status";

function BudgetSummaryStrip({
  overview,
  monthLabel,
}: {
  overview: BudgetOverviewResponse;
  monthLabel: string;
}) {
  const currency = overview.currency;
  const { totals, savings } = overview;
  const expensePct = expensePercentage(overview);
  const savingsPct = savingsPercentage(overview);
  const expenseBudgetLabel =
    totals.expense_budget > 0
      ? `${formatPercentage(expensePct)} de ${formatMoney(totals.expense_budget, currency)} en Necesidades + Gustos`
      : "Sin presupuesto en Necesidades ni Gustos";
  const savingsMeta =
    savings.target > 0
      ? `Meta ${formatMoney(savings.target, currency)} · ${formatPercentage(savingsPct)}` +
        (savings.met
          ? savings.assigned > savings.target
            ? " · Meta superada"
            : " · Meta lograda"
          : ` · Restan ${formatMoney(Math.max(0, savings.remaining), currency)}`)
      : "Sin meta definida";

  const items = [
    {
      label: "Gastos del mes",
      value: formatMoney(totals.expense_spent, currency),
      meta: expenseBudgetLabel,
      tone: totals.expense_remaining < 0 ? "danger" : "default",
    },
    {
      label: "20% asignado",
      value: formatMoney(savings.assigned, currency),
      meta: savingsMeta,
      tone: savings.met ? "success" : "default",
    },
    {
      label: "20% acumulado",
      value: formatMoney(savings.accumulated, currency),
      meta: `Hasta ${monthLabel}${
        savings.cutoff_month ? ` · desde ${formatMonth(savings.cutoff_month)}` : ""
      }`,
      tone: "default",
    },
  ] as const;

  const toneClass = {
    default: "text-[var(--text-primary)]",
    danger: "text-[var(--color-danger-text)]",
    success: "text-[var(--color-success-text)]",
  };

  return (
    <section aria-label="Resumen del presupuesto" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {items.map((item) => (
        <div
          key={item.label}
          className="min-w-0 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] p-3.5 shadow-[var(--shadow-sm)]"
        >
          <span className="block text-xs font-semibold uppercase tracking-wide text-[var(--text-tertiary)]">
            {item.label}
          </span>
          <span
            className={`mt-1 block truncate text-lg font-bold tabular-nums lg:text-xl ${toneClass[item.tone]}`}
          >
            {item.value}
          </span>
          <span className="mt-1 block text-xs text-[var(--text-tertiary)]">{item.meta}</span>
        </div>
      ))}
    </section>
  );
}

function EventsSection({
  events,
  currency,
  onDelete,
  onLinkExpenses,
  onClick,
}: {
  events: BudgetEvent[];
  currency: string;
  onDelete: (id: number) => void;
  onLinkExpenses: (event: BudgetEvent) => void;
  onClick: (event: BudgetEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;
  return (
    <section
      aria-label="Eventos temporales"
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)]"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--color-base-alt)]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <SymbolicIcon name="installments" size={16} />
          Eventos temporales
          <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-medium text-[var(--text-tertiary)]">
            {events.length}
          </span>
        </span>
        <SymbolicIcon
          name="chevron"
          size={14}
          className={`text-[var(--text-tertiary)] transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-color)] p-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              currency={currency}
              onDelete={onDelete}
              onLinkExpenses={onLinkExpenses}
              onClick={onClick}
            />
          ))}
        </div>
      )}
    </section>
  );
}

export default function BudgetPage() {
  const { month: periodMonth, setMonth: setPeriodMonth } = usePeriod();
  const [showPlanEditor, setShowPlanEditor] = useState(false);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | null>(null);
  const [showSavings, setShowSavings] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [showNewEvent, setShowNewEvent] = useState(false);
  const [linkingEvent, setLinkingEvent] = useState<BudgetEvent | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<BudgetEvent | null>(null);
  const [deleteEventConfirm, setDeleteEventConfirm] = useState<number | null>(null);

  const {
    data: overview,
    isLoading: loadingOverview,
    isError: overviewError,
    refetch: refetchOverview,
  } = useQuery({
    queryKey: ["budget-overview", periodMonth],
    queryFn: () => getBudgetOverview(periodMonth),
  });

  const {
    data: events = [],
    isLoading: loadingEvents,
    isError: eventsError,
    refetch: refetchEvents,
  } = useQuery({
    queryKey: ["budget-events"],
    queryFn: getBudgetEvents,
  });

  const { data: suggestionsData } = useQuery({
    queryKey: ["budget-suggestions", periodMonth],
    queryFn: () => getBudgetSuggestions(periodMonth),
  });

  const { data: categoriesCatalog = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
  });

  const deleteEventMutation = useDeleteBudgetEvent();

  const groups = useMemo(() => normalizeBudgetGroups(overview?.groups), [overview?.groups]);
  const flatCategories = useMemo(
    () => flattenBudgetCategories(overview?.categories ?? []),
    [overview?.categories],
  );
  const selectedCategory =
    selectedCategoryId !== null
      ? (flatCategories.find((category) => category.category_id === selectedCategoryId) ?? null)
      : null;

  if (!overview && (loadingOverview || overviewError)) {
    return (
      <div className="p-6">
        <QueryState
          isLoading={loadingOverview}
          isError={overviewError}
          hasData={false}
          onRetry={() => void refetchOverview()}
          errorMessage="No pudimos cargar el presupuesto."
          skeleton={
            <div className="space-y-4">
              <Skeleton className="h-8 w-48" variant="text" />
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                {[1, 2, 3].map((index) => (
                  <SkeletonCard key={index} lines={2} />
                ))}
              </div>
              <SkeletonCard lines={6} />
            </div>
          }
        >
          <div />
        </QueryState>
      </div>
    );
  }

  if (!overview) {
    return (
      <div className="p-6">
        <QueryState
          isLoading={false}
          isError={false}
          hasData={false}
          onRetry={() => void refetchOverview()}
          errorMessage="No pudimos cargar el presupuesto."
          skeleton={<SkeletonCard lines={4} />}
        >
          <div />
        </QueryState>
      </div>
    );
  }

  const currency = overview.currency || "ARS";
  const monthLabel = formatMonth(overview.month || periodMonth);
  const retryAll = () => {
    void refetchOverview();
    void refetchEvents();
  };

  return (
    <div className="p-6">
      {overviewError && (
        <QueryErrorBanner
          message="No pudimos actualizar el presupuesto. Mostramos los últimos datos disponibles."
          onRetry={retryAll}
        />
      )}
      {eventsError && (
        <QueryErrorBanner
          message="No pudimos actualizar los eventos temporales."
          onRetry={() => void refetchEvents()}
        />
      )}

      <PageHeader
        title="Presupuesto"
        className="mb-6"
        subtitle={
          <>
            {monthLabel} · Montos en {currency} · Plan mensual
            {!overview.editable && (
              <span className="block text-[var(--text-tertiary)]">
                Mes de solo lectura: el plan no se modifica.
              </span>
            )}
            {overview.fx_rate && (
              <span className="block text-[var(--text-tertiary)]">
                Tasa usada: {overview.fx_rate.toLocaleString("es-AR")} {overview.fx_rate_source}
                {overview.fx_rate_date ? ` (${overview.fx_rate_date})` : ""}
              </span>
            )}
          </>
        }
        actions={
          <>
            <PeriodNavigator
              month={periodMonth}
              onChange={setPeriodMonth}
              className="max-md:w-full max-md:justify-between"
            />
            <button
              type="button"
              onClick={() => setShowHelp((value) => !value)}
              title="Ayuda sobre presupuestos"
              aria-label="Ayuda sobre presupuestos"
              aria-expanded={showHelp}
              aria-controls="budget-help-panel"
              className={`h-11 w-11 rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] text-lg font-semibold shadow-sm transition-colors ${
                showHelp
                  ? "border-[var(--color-primary)] text-[var(--color-primary-strong)]"
                  : "text-[var(--text-secondary)] hover:border-[var(--color-primary)] hover:text-[var(--color-primary-strong)]"
              }`}
            >
              ?
            </button>
            {overview.has_plan && overview.editable && (
              <button
                type="button"
                onClick={() => setShowPlanEditor(true)}
                className="gnome-btn-primary gap-2 max-md:flex-1"
              >
                <SymbolicIcon name="pencil" size={14} />
                Editar plan
              </button>
            )}
            <ActionMenu
              label="Más acciones de presupuesto"
              items={[
                {
                  label: "Nuevo evento",
                  icon: <SymbolicIcon name="installments" size={14} />,
                  onSelect: () => setShowNewEvent(true),
                },
              ]}
            />
          </>
        }
      />

      {!overview.has_plan ? (
        <div className="card mb-6 p-8">
          <EmptyState
            variant="illustration"
            icon="wallet"
            title="Armá el plan del mes"
            description="Definí tres sobres —Necesidades, Gustos y Ahorro · 20%— y repartí tus categorías por promedio. Los porcentajes se derivan de los montos que elijas."
            action={
              overview.editable
                ? { label: "Armar plan del mes", onClick: () => setShowPlanEditor(true) }
                : undefined
            }
          />
        </div>
      ) : (
        <div className="space-y-6">
          <BudgetSummaryStrip overview={overview} monthLabel={monthLabel} />
          <BudgetGroupCards
            overview={overview}
            groups={groups}
            onEditGroup={() => setShowPlanEditor(true)}
            onOpenSavings={() => setShowSavings(true)}
          />
          <BudgetCategoryList
            categories={flatCategories}
            groups={groups}
            currency={currency}
            month={overview.month}
            editable={overview.editable}
            onOpenCategory={(category) => setSelectedCategoryId(category.category_id)}
          />
          {overview.editable && (
            <BudgetSecondarySuggestions
              suggestions={suggestionsData?.suggestions ?? []}
              categories={categoriesCatalog}
              month={overview.month}
              currency={currency}
              editable={overview.editable}
            />
          )}
        </div>
      )}

      <div className="mt-6">
        {loadingEvents && events.length === 0 ? (
          <p className="text-xs text-[var(--text-tertiary)]">Cargando eventos...</p>
        ) : (
          <EventsSection
            events={events}
            currency={currency}
            onDelete={(id) => setDeleteEventConfirm(id)}
            onLinkExpenses={setLinkingEvent}
            onClick={setSelectedEvent}
          />
        )}
      </div>

      {showPlanEditor && overview.editable && (
        <PlanEditorDialog
          overview={overview}
          suggestions={suggestionsData?.suggestions ?? []}
          categories={categoriesCatalog}
          onClose={() => setShowPlanEditor(false)}
        />
      )}
      {selectedCategory && (
        <CategoryPanel
          key={selectedCategory.category_id}
          category={selectedCategory}
          month={overview.month}
          currency={currency}
          editable={overview.editable}
          groups={groups}
          onClose={() => setSelectedCategoryId(null)}
        />
      )}
      {showSavings && <SavingsPanel overview={overview} onClose={() => setShowSavings(false)} />}
      {showHelp && (
        <div id="budget-help-panel">
          <BudgetHelpPanel onClose={() => setShowHelp(false)} />
        </div>
      )}
      {showNewEvent && <NewEventModal onClose={() => setShowNewEvent(false)} />}
      {linkingEvent && (
        <LinkExpensesModal event={linkingEvent} onClose={() => setLinkingEvent(null)} />
      )}
      {selectedEvent && (
        <EventSidePanel
          event={selectedEvent}
          currency={currency}
          onClose={() => setSelectedEvent(null)}
        />
      )}
      <ConfirmDialog
        isOpen={deleteEventConfirm !== null}
        title="Eliminar evento"
        message="Los gastos vinculados se conservan; solo se elimina el evento temporal. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        onConfirm={() => {
          if (deleteEventConfirm !== null) deleteEventMutation.mutate(deleteEventConfirm);
          setDeleteEventConfirm(null);
        }}
        onCancel={() => setDeleteEventConfirm(null)}
      />
    </div>
  );
}
