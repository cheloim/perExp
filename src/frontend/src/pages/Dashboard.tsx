import { Link } from "react-router-dom";
import PageHeader from "../components/ui/PageHeader";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import SymbolicIcon from "../components/SymbolicIcon";
import { ExpenseModal } from "../components/ExpenseModals";
import QuickEditPopover from "../components/QuickEditPopover";
import PeriodNavigator from "../components/PeriodNavigator";
import DashboardSkeleton from "../components/dashboard/DashboardSkeleton";
import DashboardSummaryBar from "../components/dashboard/DashboardSummaryBar";
import EvolutionCard from "../components/dashboard/EvolutionCard";
import CategorySpendingCard from "../components/dashboard/CategorySpendingCard";
import PaymentMethodsCard from "../components/dashboard/PaymentMethodsCard";
import TopMerchantsCard from "../components/dashboard/TopMerchantsCard";
import DashboardTransactionsSection from "../components/dashboard/DashboardTransactionsSection";
import ScheduledExpensesSection from "../components/dashboard/ScheduledExpensesSection";
import InstallmentLoadCard from "../components/dashboard/InstallmentLoadCard";
import { useDashboardPage } from "../hooks/useDashboardPage";
import { formatMonth } from "../utils/period";

export { CardRow } from "../components/dashboard/CardRow";

export default function Dashboard() {
  const {
    month,
    setMonth,
    selectedCategory,
    setSelectedCategory,
    handleCategorySelect,
    daysFilter,
    setDaysFilter,
    showEmptyAccounts,
    setShowEmptyAccounts,
    dashData,
    dashLoading,
    dashError,
    refetchDash,
    tagData,
    monthExpenses,
    categoriesList,
    tagsList,
    scheduledData,
    myGroup,
    pasivosData,
    monthlyLoad,
    topMerchants,
    uncategorizedCount,
    currentUser,
    editing,
    setEditing,
    saveError,
    setSaveError,
    quickEdit,
    setQuickEdit,
    createMut,
    quickUpdateMut,
    handleSave,
    openQuickEdit,
    categoryCount,
    categories,
    categoryColorMap,
    filteredExpenses,
    pieData,
    displaySpending,
    displayCurrency,
    spendingArs,
    spendingUsd,
    currentMonthLoad,
    cuotasComprometidas,
    cuotasUsd,
    useMtd,
    momVariation,
    evolution,
    evolutionAverage,
    topMerchantMax,
    paymentMethods,
    cuotasHref,
  } = useDashboardPage();

  if (!dashData && (dashLoading || dashError)) {
    return (
      <QueryState
        isLoading={dashLoading}
        isError={dashError}
        hasData={false}
        onRetry={refetchDash}
        skeleton={<DashboardSkeleton />}
        errorMessage="No pudimos cargar el Dashboard."
      >
        <div />
      </QueryState>
    );
  }

  return (
    <div className="@container space-y-8">
      {dashError && (
        <QueryErrorBanner
          message="No pudimos actualizar el Dashboard. Mostramos los últimos datos disponibles."
          onRetry={refetchDash}
        />
      )}

      <PageHeader
        title="Dashboard"
        subtitle={`${formatMonth(month)} · Resumen de tus finanzas`}
        badge={
          (myGroup && myGroup.members.length > 1) || uncategorizedCount > 0 ? (
            <span className="flex flex-wrap items-center gap-1.5">
              {myGroup && myGroup.members.length > 1 && (
                <span className="rounded-full bg-[var(--color-primary)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-primary-strong)]">
                  Grupo familiar
                </span>
              )}
              {uncategorizedCount > 0 && (
                <Link
                  to={`/expenses?uncategorized=1&month=${month}`}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--color-warning)]/40 bg-[var(--color-warning)]/10 px-2 py-0.5 text-xs font-medium text-[var(--color-warning-text)] transition-colors hover:bg-[var(--color-warning)]/20"
                >
                  <SymbolicIcon name="warning" size={12} />
                  {uncategorizedCount} sin categoría
                </Link>
              )}
            </span>
          ) : undefined
        }
        actions={
          <>
            <PeriodNavigator
              month={month}
              onChange={setMonth}
              className="min-h-11 w-full justify-between [&>button]:h-11 [&>button]:w-11 md:min-h-0 md:w-auto md:justify-center md:[&>button]:h-7 md:[&>button]:w-7"
            />
            <button
              onClick={() => setEditing(null)}
              className="gnome-btn-primary-round w-full gap-2 text-sm md:w-auto"
            >
              <span className="text-base leading-none">+</span>
              <span>Nuevo gasto</span>
            </button>
          </>
        }
      />

      {/* MFA recommendation banner */}
      {currentUser && !currentUser.mfa_enabled && currentUser.provider !== "google" && (
        <button
          onClick={() => window.dispatchEvent(new CustomEvent("open-user-panel"))}
          className="w-full flex items-center gap-3 p-4 rounded-lg bg-[var(--gnome-red-1)] border border-[var(--gnome-red-3)] hover:bg-[var(--gnome-red-2)] transition-colors cursor-pointer text-left"
        >
          <span className="text-2xl">🔒</span>
          <div className="flex-1">
            <p className="text-sm font-semibold text-[var(--gnome-red-5)]">
              Activá la autenticación de dos factores (MFA)
            </p>
            <p className="text-xs text-[var(--gnome-red-4)] mt-1">
              Tu cuenta no tiene MFA activado. Hacé clic aquí para configurarlo y proteger tu
              cuenta.
            </p>
          </div>
          <span className="text-[var(--gnome-red-4)]">→</span>
        </button>
      )}

      {/* One KPI strip: the four numbers share a single surface. */}
      <DashboardSummaryBar
        month={month}
        dashData={dashData}
        pasivosData={pasivosData}
        currentMonthLoad={currentMonthLoad}
        cuotasComprometidas={cuotasComprometidas}
        cuotasUsd={cuotasUsd}
        displaySpending={displaySpending}
        displayCurrency={displayCurrency}
        spendingArs={spendingArs}
        spendingUsd={spendingUsd}
        useMtd={useMtd}
        momVariation={momVariation}
        cuotasHref={cuotasHref}
      />

      {/* The four analytical cards share the 6/6 grid, one column on mobile. */}
      <div className="grid grid-cols-1 gap-6 @[900px]:grid-cols-2">
        {/* Evolution */}
        <EvolutionCard evolution={evolution} evolutionAverage={evolutionAverage} month={month} />

        {/* Categories */}
        <CategorySpendingCard
          month={month}
          categories={categories}
          categoryCount={categoryCount}
          categoryColorMap={categoryColorMap}
          pieData={pieData}
          selectedCategory={selectedCategory}
          onCategorySelect={handleCategorySelect}
          onClearCategory={() => setSelectedCategory(null)}
        />

        {/* Payment methods */}
        <PaymentMethodsCard
          month={month}
          tagData={tagData}
          paymentMethods={paymentMethods}
          showEmptyAccounts={showEmptyAccounts}
          onShowEmptyAccountsChange={setShowEmptyAccounts}
        />

        {/* Top merchants */}
        <TopMerchantsCard
          month={month}
          topMerchants={topMerchants}
          topMerchantMax={topMerchantMax}
        />
      </div>

      {/* Transactions: a list, not a ChartCard, so it stays full-width below. */}
      <DashboardTransactionsSection
        month={month}
        selectedCategory={selectedCategory}
        daysFilter={daysFilter}
        onDaysFilterChange={setDaysFilter}
        filteredExpenses={filteredExpenses}
        onOpenQuickEdit={openQuickEdit}
      />

      {/* Sections that do not fit the four-card mock: scheduled + installment load. */}
      <div className="grid grid-cols-1 gap-6 @[900px]:grid-cols-2">
        <ScheduledExpensesSection scheduledData={scheduledData} />

        <InstallmentLoadCard monthlyLoad={monthlyLoad} currentMonthLoad={currentMonthLoad} />
      </div>

      {editing !== undefined && (
        <ExpenseModal
          initial={editing}
          onClose={() => {
            setEditing(undefined);
            setSaveError(null);
          }}
          onSave={handleSave}
          saveError={saveError}
          isSaving={createMut.isPending}
        />
      )}

      {saveError && editing === undefined && !quickEdit && (
        <div className="fixed bottom-4 left-1/2 z-[9998] flex -translate-x-1/2 items-center gap-2 rounded-lg border border-[var(--red-3,#e01b24)]/40 bg-[var(--color-surface)] px-4 py-2 text-sm text-[var(--text-primary)] shadow-lg">
          <span>{saveError}</span>
          <button
            type="button"
            onClick={() => setSaveError(null)}
            className="text-[var(--text-tertiary)] transition hover:text-[var(--text-primary)]"
            aria-label="Cerrar error"
          >
            ✕
          </button>
        </div>
      )}

      {quickEdit && (
        <QuickEditPopover
          triggerRect={quickEdit.rect}
          onClose={() => setQuickEdit(null)}
          value={
            quickEdit.type === "category"
              ? String(
                  monthExpenses.find((expense) => expense.id === quickEdit.expenseId)
                    ?.category_id ?? "",
                )
              : String(
                  monthExpenses
                    .find((expense) => expense.id === quickEdit.expenseId)
                    ?.tags?.find((tag) => tag.group_name === "cuenta")?.id ?? "",
                )
          }
          searchPlaceholder={
            quickEdit.type === "category" ? "Buscar categoría..." : "Buscar cuenta..."
          }
          clearLabel={quickEdit.type === "category" ? "Sin categoría" : "Sin cuenta"}
          options={
            quickEdit.type === "category"
              ? categoriesList.map((category) => ({
                  value: String(category.id),
                  label: category.name,
                  color: category.color,
                }))
              : tagsList
                  .filter((tag) => tag.group_name === "cuenta")
                  .map((tag) => ({ value: String(tag.id), label: tag.name, color: tag.color }))
          }
          onSelect={(value) => {
            const id = quickEdit.expenseId;
            if (quickEdit.type === "category") {
              quickUpdateMut.mutate({
                id,
                field: "category_id",
                value: value === "__clear__" ? null : parseInt(value),
              });
            } else {
              quickUpdateMut.mutate({
                id,
                field: "cuenta",
                value: value === "__clear__" ? null : parseInt(value),
              });
            }
          }}
        />
      )}
    </div>
  );
}
