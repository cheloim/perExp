import { formatMonth } from "../utils/period";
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
import BudgetSummaryStrip from "../components/budget/BudgetSummaryStrip";
import BudgetEventsSection from "../components/budget/BudgetEventsSection";
import CategoryPanel from "../components/budget/CategoryPanel";
import PlanEditorDialog from "../components/budget/PlanEditorDialog";
import SavingsPanel from "../components/budget/SavingsPanel";
import { EventSidePanel } from "../components/budget/EventSidePanel";
import { LinkExpensesModal } from "../components/budget/LinkExpensesModal";
import { NewEventModal } from "../components/budget/NewEventModal";
import { useBudgetPage } from "../hooks/useBudgetPage";

export {
  BudgetStatusBadge,
  budgetStatusForPct,
  budgetStatusFromBackend,
} from "../components/budget/status";

export default function BudgetPage() {
  const {
    periodMonth,
    setPeriodMonth,
    showPlanEditor,
    setShowPlanEditor,
    showSavings,
    setShowSavings,
    showHelp,
    setShowHelp,
    showNewEvent,
    setShowNewEvent,
    linkingEvent,
    setLinkingEvent,
    selectedEvent,
    setSelectedEvent,
    deleteEventConfirm,
    setDeleteEventConfirm,
    overview,
    loadingOverview,
    overviewError,
    refetchOverview,
    events,
    loadingEvents,
    eventsError,
    refetchEvents,
    suggestionsData,
    categoriesCatalog,
    deleteEventMutation,
    groups,
    flatCategories,
    selectedCategory,
    setSelectedCategoryId,
  } = useBudgetPage();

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
          <BudgetEventsSection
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
