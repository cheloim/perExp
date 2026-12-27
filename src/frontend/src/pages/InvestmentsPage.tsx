import { ConfirmDialog } from "../components/ConfirmDialog";
import { InvestmentDetailModal } from "../components/InvestmentDetailModal";
import { CredentialsModal } from "../components/investments/CredentialsModal";
import { InvestmentModal } from "../components/investments/InvestmentModal";
import { InvestmentsFilters } from "../components/investments/InvestmentsFilters";
import { InvestmentsHeader } from "../components/investments/InvestmentsHeader";
import { InvestmentsTable } from "../components/investments/InvestmentsTable";
import { PortfolioCharts } from "../components/investments/PortfolioCharts";
import { PortfolioSummaryBar } from "../components/investments/PortfolioSummaryBar";
import PageState from "../components/ui/PageState";
import { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonCard } from "../components/ui/Skeleton";
import { useInvestmentsData } from "../hooks/useInvestmentsData";
import { useInvestmentsFilters } from "../hooks/useInvestmentsFilters";
import { useInvestmentsModals } from "../hooks/useInvestmentsModals";
import { useInvestmentsMutations } from "../hooks/useInvestmentsMutations";
import { usePortfolioAggregates } from "../hooks/usePortfolioAggregates";
import { useUsdDisplay } from "../hooks/useUsdDisplay";

export default function InvestmentsPage() {
  const {
    investments,
    isLoading,
    isError,
    refetch,
    settings,
    cashBalances,
    invalidate,
    invalidateSettings,
  } = useInvestmentsData();
  const {
    editing,
    setEditing,
    viewing,
    setViewing,
    viewingAggregated,
    setViewingAggregated,
    deleteConfirmId,
    setDeleteConfirmId,
    showCreds,
    setShowCreds,
  } = useInvestmentsModals();
  const { syncMsg, showSync, syncAllMut, syncBrokerMut, deleteMut, handleSave } =
    useInvestmentsMutations({
      settings,
      invalidate,
      editing,
      setEditing,
      setDeleteConfirmId,
    });
  const {
    showInUsd,
    setShowInUsd,
    usdRate,
    usdLoading,
    handleToggleUsd,
    toDisplay,
    toDisplayMoney,
  } = useUsdDisplay({ showSync });
  const {
    brokerFilter,
    setBrokerFilter,
    typeFilter,
    setTypeFilter,
    personFilter,
    setPersonFilter,
    sort,
    sorted,
    persons,
    toggleSort,
    sortAria,
  } = useInvestmentsFilters(investments);
  const {
    totalArsValue,
    totalUsdValue,
    totalArsPnl,
    totalUsdPnl,
    usdRateValue,
    byTypeEntries,
    totalValue,
    brokers,
    brokerData,
    activeBrokerData,
    portfolioPositionCount,
    arsPositionCount,
    usdPositionCount,
    arsPnlPct,
    usdPnlPct,
    portfolioValueArs,
    usdShare,
    topBroker,
    topBrokerShare,
  } = usePortfolioAggregates({ investments, brokerFilter, usdRate });

  return (
    <div className="flex flex-col min-h-0 h-full">
      {/* Header: stays visible in every query state */}
      <InvestmentsHeader
        portfolioPositionCount={portfolioPositionCount}
        activeBrokerCount={activeBrokerData.length}
        syncMsg={syncMsg}
        showInUsd={showInUsd}
        onShowArs={() => setShowInUsd(false)}
        onToggleUsd={handleToggleUsd}
        usdLoading={usdLoading}
        settings={settings}
        syncAllPending={syncAllMut.isPending}
        onSyncAll={() => syncAllMut.mutate()}
        onOpenCredentials={() => setShowCreds(true)}
        onNewInvestment={() => setEditing(null)}
      />

      {isLoading && investments.length === 0 ? (
        <PageState
          state="loading"
          className="px-6 pb-6 pt-6"
          skeleton={
            <div className="space-y-6">
              <SkeletonCard lines={2} />
              <SkeletonCard lines={4} />
            </div>
          }
        />
      ) : isError && investments.length === 0 ? (
        <PageState
          state="error"
          className="px-6 pb-6 pt-6"
          onRetry={refetch}
          errorMessage="No pudimos cargar las inversiones."
        />
      ) : investments.length === 0 ? (
        <PageState
          state="empty"
          className="px-6 pb-6 pt-6"
          emptyTitle="Sin inversiones registradas"
          emptyDescription="Cargá tu primera operación para empezar a seguir tu cartera."
          emptyAction={{
            label: "Agregar tu primera inversión",
            onClick: () => setEditing(null),
          }}
        />
      ) : (
        <PageState state="success" className="space-y-6 px-6 pb-6 pt-6">
          {isError && (
            <QueryErrorBanner
              message="No pudimos actualizar las inversiones. Mostramos los últimos datos disponibles."
              onRetry={refetch}
            />
          )}

          {/* Portfolio summary */}
          <PortfolioSummaryBar
            totalArsValue={totalArsValue}
            totalUsdValue={totalUsdValue}
            totalArsPnl={totalArsPnl}
            totalUsdPnl={totalUsdPnl}
            arsPnlPct={arsPnlPct}
            usdPnlPct={usdPnlPct}
            arsPositionCount={arsPositionCount}
            usdPositionCount={usdPositionCount}
          />

          {/* Broker + person filters */}
          <InvestmentsFilters
            brokerData={brokerData}
            brokerFilter={brokerFilter}
            onBrokerFilterChange={setBrokerFilter}
            onNewInvestment={() => setEditing(null)}
            onOpenCredentials={() => setShowCreds(true)}
            onSyncBroker={(broker) => syncBrokerMut.mutate(broker)}
            onSyncAll={() => syncAllMut.mutate()}
            syncDisabled={syncAllMut.isPending || syncBrokerMut.isPending}
            cashBalances={cashBalances}
            persons={persons}
            personFilter={personFilter}
            onPersonFilterChange={setPersonFilter}
          />

          {/* Composition + broker charts */}
          {totalValue > 0 && (
            <PortfolioCharts
              usdRate={usdRate}
              usdRateValue={usdRateValue}
              byTypeEntries={byTypeEntries}
              totalValue={totalValue}
              typeFilter={typeFilter}
              onTypeFilterChange={setTypeFilter}
              toDisplayMoney={toDisplayMoney}
              toDisplay={toDisplay}
              showInUsd={showInUsd}
              activeBrokerData={activeBrokerData}
              brokerFilter={brokerFilter}
              onBrokerFilterChange={setBrokerFilter}
              portfolioValueArs={portfolioValueArs}
              brokerData={brokerData}
              topBroker={topBroker}
              topBrokerShare={topBrokerShare}
              usdShare={usdShare}
            />
          )}

          {/* Holdings table */}
          <InvestmentsTable
            sorted={sorted}
            sort={sort}
            sortAria={sortAria}
            onToggleSort={toggleSort}
            showInUsd={showInUsd}
            usdRate={usdRate}
            toDisplay={toDisplay}
            toDisplayMoney={toDisplayMoney}
            onEdit={(inv) => setEditing(inv)}
            onDelete={(id) => setDeleteConfirmId(id)}
            onView={(inv) => {
              setViewing(inv.investments[0]);
              setViewingAggregated(inv);
            }}
            onAdd={() => setEditing(null)}
          />
        </PageState>
      )}

      {editing !== undefined && (
        <InvestmentModal
          initial={editing}
          onClose={() => setEditing(undefined)}
          onSave={handleSave}
          defaultBroker={editing === null ? brokerFilter : undefined}
          knownBrokers={brokers}
        />
      )}

      <InvestmentDetailModal
        isOpen={viewing !== null}
        investment={viewing}
        allInvestments={viewingAggregated?.investments}
        onClose={() => {
          setViewing(null);
          setViewingAggregated(null);
        }}
        onEdit={(inv) => {
          setViewing(null);
          setViewingAggregated(null);
          setEditing(inv);
        }}
      />

      {showCreds && (
        <CredentialsModal
          settings={settings}
          onClose={() => setShowCreds(false)}
          onSaved={invalidateSettings}
        />
      )}

      {deleteConfirmId !== null && (
        <ConfirmDialog
          isOpen={true}
          title="Eliminar inversión"
          message="¿Estás seguro de eliminar esta inversión? Esta acción no se puede deshacer."
          confirmLabel="Eliminar"
          onConfirm={() => {
            deleteMut.mutate(deleteConfirmId);
          }}
          onCancel={() => setDeleteConfirmId(null)}
        />
      )}
    </div>
  );
}
