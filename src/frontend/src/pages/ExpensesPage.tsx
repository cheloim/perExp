import { useState, useMemo, useEffect, useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getExpenses, getCategories, getTags, getExpenseStats } from "../api/client";
import type { Expense } from "../types";
import { ExpenseModal } from "../components/ExpenseModals";
import ExpenseDetailModal from "../components/ExpenseDetailModal";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import QuickEditPopover from "../components/QuickEditPopover";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { useExpenseFilters } from "../hooks/useExpenseFilters";
import { usePeriod } from "../hooks/usePeriod";
import { expenseQueryKeys, invalidateExpenseQueries } from "../utils/expenseQueries";
import { buildFilterChips, type FilterChip } from "../utils/expenseFilterChips";
import { paginationLabel } from "../utils/pagination";
import { formatMonth } from "../utils/period";
import { ExpensesFilterBar } from "../components/expenses/ExpensesFilterBar";
import { ExpensesHeader } from "../components/expenses/ExpensesHeader";
import { SuggestionsBanner } from "../components/expenses/SuggestionsBanner";
import { ExpensesSummary } from "../components/expenses/ExpensesSummary";
import { ExpensesTable } from "../components/expenses/ExpensesTable";
import { ExpensesPagination } from "../components/expenses/ExpensesPagination";
import { ExpenseBulkControls } from "../components/expenses/ExpenseBulkControls";
import { useExpenseSort } from "../hooks/useExpenseSort";
import { useExpenseSuggestions } from "../hooks/useExpenseSuggestions";
import { useExpenseSelection } from "../hooks/useExpenseSelection";
import { useExpenseMutations, type QuickEditTarget } from "../hooks/useExpenseMutations";
import { useExpenseBulkActions } from "../hooks/useExpenseBulkActions";
import { useExpenseCsv } from "../hooks/useExpenseCsv";

export default function ExpensesPage() {
  const queryClient = useQueryClient();
  const {
    filters,
    setFilter,
    setCategoryIds,
    setDateRange,
    clearDateRange,
    setCuenta,
    setEtiqueta,
    clearFilters,
    ready,
    searchParams,
    setSearchParams,
    searchInput,
    setSearchInput,
    unknownParams,
  } = useExpenseFilters();

  const { month: periodMonth, setMonth: setPeriodMonth } = usePeriod();

  const { sort, handleSort, serverSortKey, orderParams } = useExpenseSort();

  const {
    suggestionCount,
    showSuggestions,
    suggestionsByExpenseId,
    suggestionsBannerRef,
    handleApproveSuggestion,
    handleRejectSuggestion,
    approveAll,
    discardAll,
  } = useExpenseSuggestions({ searchParams, setSearchParams });

  const filterCategoryIds = filters.categoryIds;
  const filterUncategorized = filters.uncategorized;
  const filterPerson = filters.person;
  const filterDateFrom = filters.dateFrom;
  const filterDateTo = filters.dateTo;
  const filterTagId = filters.tagId;
  const filterUntagged = filters.untagged;
  const filterCuentaId = filters.cuentaId;
  const filterSinCuenta = filters.sinCuenta;
  const filterSearch = filters.q;
  const filterCardType = filters.cardType;
  const filterInstallment = filters.installment;

  // With no explicit range, the shared period is the date filter. An explicit
  // month link already arrives as date_from/date_to from useExpenseFilters.
  const usesExplicitRange = Boolean(filterDateFrom || filterDateTo || filters.datePreset);
  const monthFilter = usesExplicitRange ? undefined : periodMonth;
  // Keep the date control in sync with the period actually applied, even when
  // the month comes from the shared selector instead of the URL.
  const filterBarFilters = monthFilter ? { ...filters, month: monthFilter } : filters;

  // The same filters feed the table, the stats cards and the breakdowns, so
  // the numbers above always match the rows below (issue #477).
  const filterParams = {
    category_ids: filterCategoryIds.length ? filterCategoryIds.join(",") : undefined,
    uncategorized: filterUncategorized || undefined,
    person: filterPerson,
    date_from: filterDateFrom,
    date_to: filterDateTo,
    tag_id: filterTagId,
    untagged: filterUntagged || undefined,
    cuenta_id: filterCuentaId,
    sin_cuenta: filterSinCuenta || undefined,
    search: filterSearch,
    card_type: filterCardType,
    installment: filterInstallment,
    month: monthFilter,
  };

  const handleCategorySelection = useCallback(
    (values: string[]) => {
      // "Sin categoría" is exclusive: it is not an id, and it cannot coexist
      // with a category selection.
      if (values.includes("__none__")) {
        const next = new URLSearchParams(searchParams);
        next.delete("category_id");
        next.delete("category_ids");
        next.set("uncategorized", "1");
        setSearchParams(next);
        return;
      }
      setCategoryIds(values.map(Number).filter((id) => Number.isInteger(id) && id > 0));
    },
    [searchParams, setSearchParams, setCategoryIds],
  );

  const [visibleCount, setVisibleCount] = useState(100);

  const filterKey = `${filterCategoryIds.join(",")}-${filterUncategorized}-${filterPerson}-${filterDateFrom}-${filterDateTo}-${filterTagId}-${filterUntagged}-${filterCuentaId}-${filterSinCuenta}-${filterSearch}-${filterCardType}-${filterInstallment}-${monthFilter ?? ""}`;

  // A new filter set starts from the first page again. An effect (instead of a
  // state update during render) keeps the render path pure; the list keeps the
  // previous page as placeholder data while the reset settles.
  useEffect(() => {
    setVisibleCount(100);
  }, [filterKey]);

  const invalidate = () => invalidateExpenseQueries(queryClient);

  const {
    data: expenses = [],
    isLoading,
    isFetching,
    isError: expensesError,
    refetch: refetchExpenses,
  } = useQuery<Expense[]>({
    queryKey: expenseQueryKeys.list(filterKey, visibleCount, serverSortKey),
    queryFn: () => getExpenses({ ...filterParams, ...orderParams, limit: visibleCount }),
    placeholderData: (prev) => prev,
    staleTime: 30_000,
    enabled: ready,
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["categories"],
    queryFn: getCategories,
  });

  const { data: tags = [] } = useQuery({
    queryKey: ["tags"],
    queryFn: getTags,
    staleTime: 300_000,
  });

  const { data: expenseStats, isFetching: statsFetching } = useQuery({
    queryKey: expenseQueryKeys.stats(filterKey),
    queryFn: () => getExpenseStats(filterParams),
    placeholderData: (prev) => prev,
    enabled: ready,
  });

  const [editing, setEditing] = useState<Expense | null | undefined>(undefined);
  const [detailExpense, setDetailExpense] = useState<Expense | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [showMobileSummary, setShowMobileSummary] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    id: number;
    description: string;
  } | null>(null);
  const [quickEdit, setQuickEdit] = useState<QuickEditTarget | null>(null);

  const sortedExpenses = useMemo(() => {
    // Every offered sort is authoritative from the API over the whole filtered
    // dataset. Bank/person remain client-side because they are derived labels.
    if (sort.field === "date" || sort.field === "amount" || sort.field === "category") {
      return expenses;
    }

    return [...expenses].sort((a, b) => {
      const aVal = a[sort.field as keyof Expense];
      const bVal = b[sort.field as keyof Expense];
      if (aVal == null) return bVal == null ? 0 : 1;
      if (bVal == null) return -1;
      const cmp = String(aVal).localeCompare(String(bVal));
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [expenses, sort.field, sort.dir]);

  const {
    selectedIds,
    selectedExpenses,
    selectedCount,
    selectedSummary,
    allVisibleSelected,
    someVisibleSelected,
    toggleRowSelection,
    setAllVisibleSelected,
    clearSelection,
  } = useExpenseSelection({ expenses, sortedExpenses, filterKey });

  const { createMut, updateMut, quickUpdateMut, handleDelete, handleSave } = useExpenseMutations({
    filterKey,
    visibleCount,
    serverSortKey,
    sort,
    expenses,
    categories,
    tags,
    filterCategoryIds,
    filterUncategorized,
    editing,
    setSaveError,
    setDetailExpense,
    setEditing,
    setQuickEdit,
  });

  const {
    bulkPicker,
    setBulkPicker,
    bulkPending,
    bulkDeleteConfirm,
    setBulkDeleteConfirm,
    applyBulkCategory,
    applyBulkCuenta,
    applyBulkTags,
    deleteSelected,
  } = useExpenseBulkActions({ selectedExpenses, clearSelection, invalidate });

  const { exportCSV, exportSelected } = useExpenseCsv({
    filterParams,
    orderParams,
    selectedExpenses,
  });

  const cuentaTags = tags.filter((tag) => tag.group_name === "cuenta");
  const otrosTags = tags.filter((tag) => tag.group_name === "otros");

  const chips = useMemo(
    () => buildFilterChips(filters, categories, tags),
    [filters, categories, tags],
  );
  const activeFiltersCount = chips.length;

  // The header states the period actually in force and how many extra filters
  // narrow the list, so the page identity matches the rows below.
  const dateChip = chips.find((chip) => chip.kind === "date");
  const headerPeriod = dateChip?.label ?? formatMonth(filters.month ?? periodMonth);
  const extraFiltersCount = activeFiltersCount - (dateChip ? 1 : 0);
  const headerFilters =
    extraFiltersCount > 0
      ? `${extraFiltersCount} filtro${extraFiltersCount === 1 ? "" : "s"} activo${
          extraFiltersCount === 1 ? "" : "s"
        }`
      : null;
  const headerSubtitle = [headerPeriod, headerFilters].filter(Boolean).join(" · ");

  const clearChip = useCallback(
    (chip: FilterChip) => {
      switch (chip.kind) {
        case "search":
          setSearchInput("");
          setFilter("q", undefined);
          break;
        case "category":
          setCategoryIds(filterCategoryIds.filter((id) => id !== chip.value));
          break;
        case "uncategorized":
          handleCategorySelection([]);
          break;
        case "cuenta":
        case "sin_cuenta":
          setCuenta("");
          break;
        case "tag":
        case "untagged":
          setEtiqueta("");
          break;
        case "date":
          clearDateRange();
          break;
        case "person":
          setFilter("person", undefined);
          break;
        case "card_type":
          setFilter("card_type", undefined);
          break;
        case "installment":
          setFilter("installment", undefined);
          break;
      }
    },
    [
      filterCategoryIds,
      setCategoryIds,
      handleCategorySelection,
      setCuenta,
      setEtiqueta,
      clearDateRange,
      setFilter,
      setSearchInput,
    ],
  );

  const resultSummary = filterSearch
    ? `${paginationLabel(expenses.length, expenseStats?.count)} para «${filterSearch}»`
    : activeFiltersCount > 0 && !isLoading
      ? `${paginationLabel(expenses.length, expenseStats?.count)} con los filtros aplicados`
      : "";

  if (expensesError && !isLoading && expenses.length === 0) {
    return (
      <div className="p-6">
        <QueryState
          isError
          hasData={false}
          onRetry={refetchExpenses}
          errorMessage="No pudimos cargar los gastos."
        >
          <div />
        </QueryState>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${selectedCount > 0 ? "pb-52 md:pb-28" : "pb-20 md:pb-0"}`}>
      {expensesError && (
        <QueryErrorBanner
          message="No pudimos actualizar los gastos. Mostramos los últimos datos disponibles."
          onRetry={refetchExpenses}
        />
      )}
      {unknownParams.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-[var(--color-warning)]/30 bg-[var(--color-warning)]/10 px-4 py-3 text-sm"
        >
          No reconocemos estos filtros: {unknownParams.join(", ")}. Se ignoraron.
        </div>
      )}
      {/* Header — list-first on mobile: one compact row, then search and rows. */}
      <ExpensesHeader
        subtitle={headerSubtitle}
        month={filters.month ?? periodMonth}
        onMonthChange={setPeriodMonth}
        filtersExpanded={filtersExpanded}
        onToggleFilters={() => setFiltersExpanded((current) => !current)}
        searchParams={searchParams}
        onApplyView={(params) => setSearchParams(params)}
        onExportCsv={exportCSV}
        onNewExpense={() => setEditing(null)}
      />

      {/* Category suggestions banner */}
      {showSuggestions && (
        <SuggestionsBanner
          count={suggestionCount}
          bannerRef={suggestionsBannerRef}
          onApproveAll={approveAll}
          onDiscardAll={discardAll}
        />
      )}

      <ExpensesFilterBar
        filters={filterBarFilters}
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        expanded={filtersExpanded}
        onToggleExpanded={() => setFiltersExpanded((current) => !current)}
        categories={categories}
        tags={tags}
        chips={chips}
        resultSummary={resultSummary}
        onCategoryChange={handleCategorySelection}
        onCuentaChange={setCuenta}
        onTagChange={setEtiqueta}
        onDateRangeChange={setDateRange}
        onClearChip={clearChip}
        onClearAll={clearFilters}
        searchParams={searchParams}
        onApplyView={(params) => setSearchParams(params)}
      />

      {/* Stats cards + Charts */}
      {ready && (
        <ExpensesSummary
          expenses={expenses}
          expenseStats={expenseStats}
          statsFetching={statsFetching}
          filtersMonth={filters.month}
          filterDateFrom={filterDateFrom}
          filterDateTo={filterDateTo}
          monthFilter={monthFilter}
          showMobileSummary={showMobileSummary}
          onToggleMobileSummary={() => setShowMobileSummary((current) => !current)}
        />
      )}

      <div
        aria-busy={isFetching && !isLoading}
        className={`card overflow-hidden transition-opacity ${
          isFetching && !isLoading ? "opacity-60" : ""
        }`}
      >
        <ExpensesTable
          expenses={expenses}
          sortedExpenses={sortedExpenses}
          isLoading={isLoading}
          activeFiltersCount={activeFiltersCount}
          onClearFilters={clearFilters}
          onCreateExpense={() => setEditing(null)}
          sort={sort}
          onSort={handleSort}
          selectedIds={selectedIds}
          onToggleRowSelection={toggleRowSelection}
          allVisibleSelected={allVisibleSelected}
          someVisibleSelected={someVisibleSelected}
          onSelectAllChange={setAllVisibleSelected}
          onOpenDetail={setDetailExpense}
          onQuickEdit={(expenseId, type, rect) => setQuickEdit({ expenseId, type, rect })}
          onEdit={setEditing}
          onDelete={(expense) =>
            setDeleteConfirm({ id: expense.id, description: expense.description })
          }
          showSuggestions={showSuggestions}
          suggestionsByExpenseId={suggestionsByExpenseId}
          onApproveSuggestion={handleApproveSuggestion}
          onRejectSuggestion={handleRejectSuggestion}
        />
      </div>

      <ExpensesPagination
        shown={expenses.length}
        total={expenseStats?.count}
        visibleCount={visibleCount}
        onShowMore={() => setVisibleCount((prev) => prev + 100)}
      />

      <ExpenseBulkControls
        selectedCount={selectedCount}
        selectedSummary={selectedSummary}
        selectedExpenses={selectedExpenses}
        bulkPending={bulkPending}
        bulkPicker={bulkPicker}
        onBulkPickerChange={setBulkPicker}
        categories={categories}
        cuentaTags={cuentaTags}
        otrosTags={otrosTags}
        onBulkCategory={applyBulkCategory}
        onBulkCuenta={applyBulkCuenta}
        onBulkTags={applyBulkTags}
        onExportSelected={exportSelected}
        onRequestBulkDelete={() => setBulkDeleteConfirm(true)}
        onClearSelection={clearSelection}
      />

      {detailExpense && (
        <ExpenseDetailModal
          expense={detailExpense}
          onClose={() => setDetailExpense(null)}
          onEdit={() => {
            setDetailExpense(null);
            setEditing(detailExpense);
          }}
          onDelete={() => {
            setDetailExpense(null);
            setDeleteConfirm({
              id: detailExpense.id,
              description: detailExpense.description,
            });
          }}
        />
      )}

      {editing !== undefined && (
        <ExpenseModal
          initial={editing}
          onClose={() => {
            setEditing(undefined);
            setSaveError(null);
          }}
          onSave={handleSave}
          saveError={saveError}
          isSaving={createMut.isPending || updateMut.isPending}
        />
      )}

      {deleteConfirm && (
        <ConfirmDialog
          isOpen={true}
          title="Confirmar eliminación"
          message={`¿Estás seguro de eliminar "${deleteConfirm.description}"?`}
          confirmLabel="Eliminar"
          onConfirm={() => {
            handleDelete(deleteConfirm.id, deleteConfirm.description);
            setDeleteConfirm(null);
          }}
          onCancel={() => setDeleteConfirm(null)}
        />
      )}

      {bulkDeleteConfirm && (
        <ConfirmDialog
          isOpen={true}
          title="Eliminar gastos"
          message={`¿Eliminar ${selectedCount} gasto${
            selectedCount !== 1 ? "s" : ""
          }${selectedSummary ? ` (${selectedSummary})` : ""}? Esta acción no se puede deshacer.`}
          confirmLabel="Eliminar"
          onConfirm={deleteSelected}
          onCancel={() => setBulkDeleteConfirm(false)}
        />
      )}

      {quickEdit && (
        <QuickEditPopover
          triggerRect={quickEdit.rect}
          onClose={() => setQuickEdit(null)}
          value={
            quickEdit.type === "category"
              ? String(expenses.find((e) => e.id === quickEdit.expenseId)?.category_id ?? "")
              : String(
                  expenses
                    .find((e) => e.id === quickEdit.expenseId)
                    ?.tags?.find((t) => t.group_name === "cuenta")?.id ?? "",
                )
          }
          searchPlaceholder={
            quickEdit.type === "category" ? "Buscar categoría..." : "Buscar cuenta..."
          }
          clearLabel={quickEdit.type === "category" ? "Sin categoría" : "Sin cuenta"}
          options={
            quickEdit.type === "category"
              ? categories.map((c) => ({
                  value: String(c.id),
                  label: c.name,
                  color: c.color,
                }))
              : tags
                  .filter((t) => t.group_name === "cuenta")
                  .map((t) => ({ value: String(t.id), label: t.name, color: t.color }))
          }
          onSelect={(val) => {
            const id = quickEdit.expenseId;
            if (quickEdit.type === "category") {
              const catId = val === "__clear__" ? null : parseInt(val);
              quickUpdateMut.mutate({ id, field: "category_id", value: catId });
            } else {
              const tagId = val === "__clear__" ? null : parseInt(val);
              quickUpdateMut.mutate({ id, field: "cuenta", value: tagId });
            }
          }}
        />
      )}
    </div>
  );
}
