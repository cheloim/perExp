import { useState, useMemo, useRef, useEffect, useCallback, Fragment } from "react";
import { Link } from "react-router-dom";
import { showToast } from "../utils/toast";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useUndoToast } from "../hooks/useUndoToast";
import {
  getExpenses,
  getCategories,
  getTags,
  bulkUpdateTags,
  getExpenseStats,
  createExpense,
  updateExpense,
  deleteExpense,
  bulkDeleteExpenses,
  bulkUpdateFields,
  getSuggestions,
  approveSuggestion,
  rejectSuggestion,
  approveAllSuggestions,
  discardAllSuggestions,
} from "../api/client";
import type { Expense, ExpenseCreate } from "../types";
import { ExpenseModal } from "../components/ExpenseModals";
import ExpenseDetailModal from "../components/ExpenseDetailModal";
import EmptyState from "../components/ui/EmptyState";
import QueryState, { QueryErrorBanner } from "../components/ui/QueryState";
import { SkeletonRow } from "../components/ui/Skeleton";
import SymbolicIcon from "../components/SymbolicIcon";
import QuickEditPopover from "../components/QuickEditPopover";
import BulkActionBar from "../components/BulkActionBar";
import BulkTagPicker from "../components/BulkTagPicker";
import { getCategoryIcon } from "../utils/categoryIcon";
import {
  formatMoney,
  titleCase,
  SortIcon,
  categoryGroupOptions,
  formatDateDMY,
} from "../utils/format";
import { useExpenseFilters } from "../hooks/useExpenseFilters";
import { usePeriod } from "../hooks/usePeriod";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { expenseQueryKeys, invalidateExpenseQueries } from "../utils/expenseQueries";
import { buildFilterChips, type FilterChip } from "../utils/expenseFilterChips";
import { hasMorePages, paginationLabel } from "../utils/pagination";
import { ExpensesFilterBar } from "../components/expenses/ExpensesFilterBar";
import { SavedViewsMenu } from "../components/expenses/SavedViewsMenu";
import PeriodNavigator from "../components/PeriodNavigator";
import PageHeader from "../components/ui/PageHeader";
import ActionMenu from "../components/ui/ActionMenu";
import { formatMonth } from "../utils/period";

type SortField = "date" | "category" | "bank" | "person" | "amount";
type SortDir = "asc" | "desc";

function hasMissingData(exp: Expense): boolean {
  return !exp.category_id;
}

function SelectAllCheckbox({
  checked,
  indeterminate,
  onChange,
  label,
}: {
  checked: boolean;
  indeterminate: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  const ref = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (ref.current) ref.current.indeterminate = indeterminate;
  }, [indeterminate]);

  return (
    <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
      <input
        ref={ref}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        aria-label={label}
        title={label}
        className="h-4 w-4 cursor-pointer accent-[var(--color-primary)]"
      />
    </label>
  );
}

function selectionSummary(selected: Expense[]): string {
  const totals = new Map<string, number>();
  for (const expense of selected) {
    const currency = expense.currency || "ARS";
    totals.set(currency, (totals.get(currency) ?? 0) + expense.amount);
  }
  return [...totals.entries()].map(([currency, total]) => formatMoney(total, currency)).join(" + ");
}

function SortableHeader({
  field,
  label,
  className,
  sort,
  onSort,
}: {
  field: SortField;
  label: string;
  className: string;
  sort: { field: SortField; dir: SortDir };
  onSort: (field: SortField) => void;
}) {
  const active = sort.field === field;
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
      className={className}
    >
      <button
        type="button"
        onClick={() => onSort(field)}
        className="inline-flex w-full items-center gap-1 text-left"
      >
        {label} <SortIcon field={field} sort={sort} />
      </button>
    </th>
  );
}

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

  const [sort, setSort] = useState<{ field: SortField; dir: SortDir }>({
    field: "date",
    dir: "desc",
  });
  const handleSort = (field: SortField) => {
    setSort((current) => ({
      field,
      dir: current.field === field && current.dir === "asc" ? "desc" : "asc",
    }));
  };
  // Date, amount and category are ordered by the API over the whole filtered
  // dataset. Description is encrypted and is not offered as a sort.
  const serverSortable =
    sort.field === "date" || sort.field === "amount" || sort.field === "category";
  const serverSortKey = serverSortable ? `${sort.field}:${sort.dir}` : "date:desc";
  const orderParams = serverSortable
    ? { sort: sort.field as "date" | "amount" | "category", direction: sort.dir }
    : {};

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

  // Category suggestions from API
  const {
    data: suggestionsData = [],
    refetch: refetchSuggestions,
    isFetched: suggestionsFetched,
  } = useQuery({
    queryKey: ["suggestions"],
    queryFn: () => getSuggestions("pending"),
    staleTime: 30_000,
  });
  const showSuggestions = suggestionsData.length > 0;
  const suggestionsByExpenseId = useMemo(
    () => new Map(suggestionsData.map((s) => [s.expense_id, s])),
    [suggestionsData],
  );

  const suggestionsBannerRef = useRef<HTMLDivElement>(null);

  // "Ver sugerencias" from a notification lands here. Take the user to the
  // banner instead of dropping them at the top of an unfiltered table (#455).
  const wantsSuggestions = searchParams.get("category_suggestions") === "1";
  useEffect(() => {
    if (!wantsSuggestions || !suggestionsFetched) return;
    if (showSuggestions) {
      suggestionsBannerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    } else {
      // The notification outlived its suggestions: say so instead of nothing.
      showToast("No hay sugerencias pendientes", "info", 5000, "bottom-center");
    }
    const next = new URLSearchParams(searchParams);
    next.delete("category_suggestions");
    setSearchParams(next, { replace: true });
  }, [wantsSuggestions, suggestionsFetched, showSuggestions, searchParams, setSearchParams]);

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
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [bulkPicker, setBulkPicker] = useState<{
    type: "category" | "cuenta" | "tags";
    rect: DOMRect;
  } | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const lastSelectedRef = useRef<number | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    id: number;
    description: string;
  } | null>(null);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);
  const [quickEdit, setQuickEdit] = useState<{
    expenseId: number;
    type: "category" | "cuenta";
    rect: DOMRect;
  } | null>(null);

  const createMut = useMutation({
    mutationFn: createExpense,
    onSuccess: () => {
      invalidate();
      setSaveError(null);
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["installments-monthly-load"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
    onError: (e: Error) => setSaveError(e.message),
  });

  const updateMut = useMutation({
    mutationFn: ({ id, data }: { id: number; data: Partial<ExpenseCreate> }) =>
      updateExpense(id, data),
    onSuccess: () => {
      invalidate();
      setSaveError(null);
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["installments-monthly-load"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
    onError: (e: Error) => setSaveError(e.message),
  });

  const quickUpdateMut = useMutation({
    mutationFn: async ({
      id,
      field,
      value,
    }: {
      id: number;
      field: "category_id" | "cuenta";
      value: number | null;
    }) => {
      if (field === "category_id") {
        return updateExpense(id, { category_id: value });
      }
      // "cuenta" = tag swap. Build new tag_ids preserving non-cuenta tags.
      const exp = expenses.find((e) => e.id === id);
      const keepTagIds = (exp?.tags ?? [])
        .filter((t) => t.group_name !== "cuenta")
        .map((t) => t.id);
      const newTagIds = value != null ? [...keepTagIds, value] : keepTagIds;
      return updateExpense(id, { tag_ids: newTagIds });
    },
    onMutate: async ({ id, field, value }) => {
      await queryClient.cancelQueries({ queryKey: ["expenses-list"] });
      const queryKey = expenseQueryKeys.list(filterKey, visibleCount, serverSortKey);
      const previous = queryClient.getQueryData<Expense[]>(queryKey);
      queryClient.setQueryData<Expense[]>(queryKey, (old) => {
        if (!old) return old;
        // Under a category filter, a row that no longer matches has to leave
        // the table now; the invalidated aggregates catch up with the server.
        if (field === "category_id") {
          const stillMatches =
            (filterCategoryIds.length === 0 ||
              (value != null && filterCategoryIds.includes(value))) &&
            !(filterUncategorized && value != null);
          if (!stillMatches) return old.filter((e) => e.id !== id);
        }
        return old.map((e) => {
          if (e.id !== id) return e;
          if (field === "category_id") {
            const cat = categories.find((c) => c.id === value);
            return {
              ...e,
              category_id: value,
              category_name: cat?.name ?? null,
              category_color: cat?.color ?? null,
            };
          }
          // cuenta tag swap
          const keepTags = (e.tags ?? []).filter((t) => t.group_name !== "cuenta");
          const newTag = value != null ? tags.find((t) => t.id === value) : undefined;
          return {
            ...e,
            tags: newTag ? [...keepTags, newTag] : keepTags,
          };
        });
      });
      return { previous, queryKey };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) {
        queryClient.setQueryData(ctx.queryKey, ctx.previous);
      }
      setSaveError("Error al actualizar");
    },
    onSettled: () => {
      invalidate();
      setQuickEdit(null);
    },
  });

  const deleteMut = useMutation({
    mutationFn: deleteExpense,
    onSuccess: () => {
      invalidate();
    },
    onError: (_err, id) => {
      // Restore on API failure
      const saved = pendingDeletes.current.get(id);
      if (saved?.expense) {
        queryClient.setQueryData<Expense[]>(
          expenseQueryKeys.list(filterKey, visibleCount, serverSortKey),
          (old) =>
            old
              ? [...old, saved.expense].sort((a, b) =>
                  sort.field === "amount"
                    ? sort.dir === "asc"
                      ? a.amount - b.amount
                      : b.amount - a.amount
                    : sort.dir === "asc"
                      ? a.date.localeCompare(b.date)
                      : b.date.localeCompare(a.date),
                )
              : [saved.expense],
        );
      }
      pendingDeletes.current.delete(id);
    },
  });

  const { show: showUndo } = useUndoToast();
  const pendingDeletes = useRef<
    Map<number, { timer: ReturnType<typeof setTimeout>; expense: Expense }>
  >(new Map());

  const handleDelete = (id: number, description: string) => {
    // Optimistic: remove from list immediately
    const queryKey = expenseQueryKeys.list(filterKey, visibleCount, serverSortKey);
    const current = queryClient.getQueryData<Expense[]>(queryKey) ?? [];
    const removed = current.find((e) => e.id === id);

    queryClient.setQueryData<Expense[]>(
      queryKey,
      current.filter((e) => e.id !== id),
    );

    const timer = setTimeout(() => {
      deleteMut.mutate(id);
      pendingDeletes.current.delete(id);
    }, 3000);
    pendingDeletes.current.set(id, { timer, expense: removed! });

    showUndo(
      `"${description}" eliminado`,
      () => {},
      () => {
        // Undo: restore expense and cancel API call
        const entry = pendingDeletes.current.get(id);
        if (entry) {
          clearTimeout(entry.timer);
          pendingDeletes.current.delete(id);
          const existing = queryClient.getQueryData<Expense[]>(queryKey) ?? [];
          queryClient.setQueryData<Expense[]>(
            queryKey,
            [...existing, entry.expense].sort((a, b) =>
              sort.field === "amount"
                ? sort.dir === "asc"
                  ? a.amount - b.amount
                  : b.amount - a.amount
                : sort.dir === "asc"
                  ? a.date.localeCompare(b.date)
                  : b.date.localeCompare(a.date),
            ),
          );
        }
      },
    );
  };

  const handleSave = async (data: ExpenseCreate) => {
    setSaveError(null);
    if (editing && editing.id) {
      const updated = await updateMut.mutateAsync({ id: editing.id, data });
      showToast("Gasto actualizado", "success", 5000, "bottom-center", {
        body: `${updated.description} · ${formatMoney(updated.amount, updated.currency)}`,
        action: { label: "Ver", onClick: () => setDetailExpense(updated) },
      });
    } else {
      const saved = await createMut.mutateAsync(data);
      showToast("Gasto guardado", "success", 5000, "bottom-center", {
        body: `${saved.description} · ${formatMoney(saved.amount, saved.currency)}`,
        action: { label: "Ver", onClick: () => setDetailExpense(saved) },
        secondaryAction: { label: "Cargar otro", onClick: () => setEditing(null) },
      });
    }
  };

  const thClass = (field: SortField) =>
    `px-4 py-3 text-left cursor-pointer select-none hover:bg-[var(--color-base-alt)] whitespace-nowrap text-xs font-medium text-[var(--text-secondary)] uppercase ${
      sort.field === field ? "text-[var(--color-primary-strong)]" : ""
    }`;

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

  const selectedExpenses = useMemo(
    () => sortedExpenses.filter((expense) => selectedIds.has(expense.id)),
    [sortedExpenses, selectedIds],
  );

  const selectedCount = selectedExpenses.length;
  const selectedSummary = useMemo(() => selectionSummary(selectedExpenses), [selectedExpenses]);
  const allVisibleSelected =
    sortedExpenses.length > 0 && sortedExpenses.every((expense) => selectedIds.has(expense.id));
  const someVisibleSelected = !allVisibleSelected && selectedCount > 0;

  // A selection only makes sense against the rows the user is looking at.
  useEffect(() => {
    setSelectedIds(new Set());
  }, [filterKey]);

  // Escape clears the selection, except while a text field has focus.
  useEffect(() => {
    if (selectedIds.size === 0) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as HTMLElement | null;
      const typingField =
        target instanceof HTMLInputElement &&
        !["checkbox", "radio", "button", "submit"].includes(target.type);
      if (typingField || target?.tagName === "TEXTAREA" || target?.tagName === "SELECT") {
        return;
      }
      if (target?.isContentEditable) return;
      setSelectedIds(new Set());
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectedIds.size]);

  const toggleRowSelection = (id: number, shiftKey: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      const anchor = lastSelectedRef.current;
      if (shiftKey && anchor != null && anchor !== id) {
        const order = sortedExpenses.map((expense) => expense.id);
        const from = order.indexOf(anchor);
        const to = order.indexOf(id);
        if (from !== -1 && to !== -1) {
          const [start, end] = from < to ? [from, to] : [to, from];
          for (let i = start; i <= end; i += 1) next.add(order[i]);
          lastSelectedRef.current = id;
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      lastSelectedRef.current = id;
      return next;
    });
  };

  const plural = (count: number) => (count === 1 ? "gasto" : "gastos");

  const runBulk = async (
    ids: number[],
    action: () => Promise<{ updated?: number; deleted?: number }>,
    message: (count: number) => string,
  ) => {
    if (ids.length === 0 || bulkPending) return;
    setBulkPending(true);
    try {
      const result = await action();
      invalidate();
      setSelectedIds(new Set());
      const count = result.updated ?? result.deleted ?? ids.length;
      showToast(message(count), "success", 4500, "bottom-center");
    } catch (error) {
      // A partially applied action still changed data; refresh before telling.
      invalidate();
      showToast(
        error instanceof Error ? error.message : "No se pudo completar la acción",
        "error",
        6000,
        "top-right",
      );
    } finally {
      setBulkPending(false);
    }
  };

  const applyBulkCategory = (value: string) => {
    const ids = selectedExpenses.map((expense) => expense.id);
    setBulkPicker(null);
    const categoryId = value === "__clear__" ? null : parseInt(value);
    void runBulk(
      ids,
      () => bulkUpdateFields(ids, { category_id: categoryId }),
      (count) => `Categoría actualizada en ${count} ${plural(count)}`,
    );
  };

  const applyBulkCuenta = (value: string) => {
    const ids = selectedExpenses.map((expense) => expense.id);
    setBulkPicker(null);
    if (value === "__clear__") {
      const cuentaIds = [
        ...new Set(
          selectedExpenses.flatMap((expense) =>
            (expense.tags ?? []).filter((tag) => tag.group_name === "cuenta").map((tag) => tag.id),
          ),
        ),
      ];
      if (cuentaIds.length === 0) {
        setSelectedIds(new Set());
        return;
      }
      void runBulk(
        ids,
        () => bulkUpdateTags({ ids, tag_ids: cuentaIds, mode: "remove" }),
        (count) => `Cuenta quitada en ${count} ${plural(count)}`,
      );
      return;
    }
    const tagId = parseInt(value);
    void runBulk(
      ids,
      () => bulkUpdateTags({ ids, tag_ids: [tagId], mode: "add" }),
      (count) => `Cuenta actualizada en ${count} ${plural(count)}`,
    );
  };

  const applyBulkTags = (addIds: number[], removeIds: number[]) => {
    const ids = selectedExpenses.map((expense) => expense.id);
    setBulkPicker(null);
    void runBulk(
      ids,
      async () => {
        let updated = 0;
        if (addIds.length > 0) {
          const result = await bulkUpdateTags({ ids, tag_ids: addIds, mode: "add" });
          updated = result.updated;
        }
        if (removeIds.length > 0) {
          const result = await bulkUpdateTags({ ids, tag_ids: removeIds, mode: "remove" });
          updated = result.updated;
        }
        return { updated };
      },
      (count) => `Etiquetas actualizadas en ${count} ${plural(count)}`,
    );
  };

  const deleteSelected = () => {
    const ids = selectedExpenses.map((expense) => expense.id);
    setBulkDeleteConfirm(false);
    void runBulk(
      ids,
      () => bulkDeleteExpenses(ids),
      (count) => `${count} ${plural(count)} eliminado${count === 1 ? "" : "s"}`,
    );
  };

  const buildCsv = (rows: Expense[]) => {
    const headers = ["Fecha", "Descripción", "Monto", "Moneda", "Categoría", "Cuenta", "Etiquetas"];
    const lines = rows.map((expense) => [
      expense.date,
      `"${expense.description.replace(/"/g, '""')}"`,
      expense.amount,
      expense.currency || "ARS",
      expense.category_name || "",
      expense.tags?.find((tag) => tag.group_name === "cuenta")?.name || "",
      expense.tags
        ?.filter((tag) => tag.group_name !== "categoria" && tag.group_name !== "cuenta")
        .map((tag) => tag.name)
        .join("; ") || "",
    ]);
    return [headers.join(","), ...lines.map((line) => line.join(","))].join("\n");
  };

  const downloadCsv = (rows: Expense[], filename: string) => {
    const blob = new Blob(["\uFEFF" + buildCsv(rows)], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  const exportCSV = async () => {
    const allData = await getExpenses({
      ...filterParams,
      ...orderParams,
      limit: 10000,
    });
    downloadCsv(allData, `gastos_${new Date().toISOString().slice(0, 10)}.csv`);
  };

  const exportSelected = () => {
    if (selectedExpenses.length === 0) return;
    downloadCsv(
      selectedExpenses,
      `gastos_seleccionados_${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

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
      <PageHeader
        title="Gastos"
        subtitle={headerSubtitle}
        className="max-md:flex-row max-md:items-start max-md:justify-between max-md:gap-2"
        actionsClassName="max-md:w-auto max-md:flex-nowrap"
        actions={
          <>
            <div className="flex items-center gap-1 md:hidden">
              <PeriodNavigator
                compact
                month={filters.month ?? periodMonth}
                onChange={setPeriodMonth}
              />
              <button
                type="button"
                onClick={() => setFiltersExpanded((current) => !current)}
                aria-expanded={filtersExpanded}
                aria-controls="expense-filter-fields"
                aria-label="Filtros"
                title="Filtros"
                className="flex h-11 w-11 items-center justify-center rounded-full border border-[var(--border-color)] bg-[var(--color-surface)] text-[var(--text-secondary)] transition-colors hover:text-[var(--color-primary-strong)]"
              >
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                  <path
                    d="M4 6h16M7 12h10M10 18h4"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                  />
                </svg>
              </button>
              <SavedViewsMenu
                searchParams={searchParams}
                onApply={(params) => setSearchParams(params)}
              />
              <ActionMenu
                label="Más acciones de gastos"
                items={[
                  {
                    label: "Exportar CSV",
                    icon: <SymbolicIcon name="upload" size={14} />,
                    onSelect: () => exportCSV(),
                  },
                ]}
              />
            </div>

            <div className="hidden items-center gap-2 md:flex">
              <PeriodNavigator month={filters.month ?? periodMonth} onChange={setPeriodMonth} />
              <button
                onClick={exportCSV}
                className="gnome-btn-secondary-round text-sm"
                title="Exportar gastos a CSV"
              >
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" className="inline mr-1">
                  <path
                    d="M3 10v3h10v-3M8 2v8M5 7l3 3 3-3"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                Exportar CSV
              </button>
              <button onClick={() => setEditing(null)} className="gnome-btn-primary-round text-sm">
                <span className="text-base leading-none">+</span>
                <span>Nuevo gasto</span>
              </button>
            </div>
          </>
        }
      />

      {/* Category suggestions banner */}
      {showSuggestions && (
        <div
          ref={suggestionsBannerRef}
          className="card border-l-4 border-l-purple-500 bg-purple-500/5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 sm:px-4 sm:py-3">
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-[var(--text-primary)] sm:text-sm">
                <SymbolicIcon
                  name="sparkles"
                  size={14}
                  className="mr-1 inline-block align-[-2px] text-[var(--color-primary-strong)]"
                />
                {suggestionsData.length} sugerencia
                {suggestionsData.length !== 1 ? "s" : ""} de categoría
              </p>
              <p className="mt-0.5 hidden text-xs text-[var(--text-tertiary)] sm:block">
                Revisá las sugerencias inline y aplicá las que correspondan
              </p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <button
                onClick={async () => {
                  await approveAllSuggestions(0.7);
                  invalidate();
                  refetchSuggestions();
                }}
                className="gnome-btn-secondary-round text-xs"
                title="Aplica las sugerencias con confianza alta (≥70%)"
              >
                Aplicar todas
              </button>
              <button
                onClick={async () => {
                  await discardAllSuggestions();
                  refetchSuggestions();
                }}
                className="text-xs text-[var(--text-tertiary)] hover:text-[var(--text-primary)]"
              >
                Descartar todas
              </button>
            </div>
          </div>
        </div>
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
      {ready &&
        (() => {
          const arsExpenses = expenses.filter((e) => (e.currency || "ARS") === "ARS");
          const arsTotal = expenseStats?.total ?? arsExpenses.reduce((s, e) => s + e.amount, 0);
          const totalCount = expenseStats?.count ?? expenses.length;
          const avg =
            expenseStats?.avg ?? (arsExpenses.length > 0 ? arsTotal / arsExpenses.length : 0);
          const max = arsExpenses.length > 0 ? Math.max(...arsExpenses.map((e) => e.amount)) : 0;
          // The category analysis lives on its own page. Carry the month when
          // the active range maps to exactly one calendar month.
          const monthForLink =
            filters.month ??
            (filterDateFrom && filterDateTo
              ? filterDateFrom.slice(0, 7) === filterDateTo.slice(0, 7)
                ? filterDateFrom.slice(0, 7)
                : undefined
              : monthFilter);
          const statCards = (
            <div
              aria-busy={statsFetching}
              className={`grid grid-cols-2 gap-3 transition-opacity sm:grid-cols-4 ${
                statsFetching ? "opacity-70" : ""
              }`}
            >
              <div className="card p-3">
                <p className="text-xs text-tertiary uppercase">Total ARS</p>
                <p className="text-lg font-bold text-primary">
                  {expenseStats === undefined ? (
                    <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
                  ) : (
                    formatMoney(arsTotal, "ARS")
                  )}
                </p>
              </div>
              <div className="card p-3">
                <p className="text-xs text-tertiary uppercase">Gastos</p>
                <p className="text-lg font-bold text-primary">
                  {expenseStats === undefined ? (
                    <span className="inline-block h-5 w-10 animate-pulse rounded bg-[var(--color-base-alt)]" />
                  ) : (
                    totalCount
                  )}
                </p>
              </div>
              <div className="card p-3">
                <p className="text-xs text-tertiary uppercase">Promedio ARS</p>
                <p className="text-lg font-bold text-primary">
                  {expenseStats === undefined ? (
                    <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
                  ) : (
                    formatMoney(avg, "ARS")
                  )}
                </p>
              </div>
              <div className="card p-3">
                <p className="text-xs text-tertiary uppercase">Gasto más alto</p>
                <p className="text-lg font-bold text-primary">
                  {expenseStats === undefined ? (
                    <span className="inline-block h-5 w-20 animate-pulse rounded bg-[var(--color-base-alt)]" />
                  ) : (
                    formatMoney(max, "ARS")
                  )}
                </p>
              </div>
            </div>
          );

          return (
            <>
              <div className="md:hidden">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowMobileSummary((current) => !current)}
                    aria-expanded={showMobileSummary}
                    className="flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] px-4 py-2.5 text-left shadow-[var(--shadow-sm)]"
                  >
                    <span className="min-w-0 truncate text-sm text-[var(--text-primary)]">
                      {expenseStats === undefined ? (
                        "Cargando resumen…"
                      ) : (
                        <>
                          <b>{totalCount}</b> gastos · <b>{formatMoney(arsTotal, "ARS")}</b> · prom.{" "}
                          {formatMoney(avg, "ARS")}
                        </>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
                      Resumen
                      <svg
                        width="12"
                        height="12"
                        viewBox="0 0 12 12"
                        fill="none"
                        aria-hidden="true"
                        className={`transition-transform ${showMobileSummary ? "rotate-180" : ""}`}
                      >
                        <path
                          d="M3 4.5L6 7.5L9 4.5"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </span>
                  </button>
                  <Link
                    to={monthForLink ? `/cat-dashboard?month=${monthForLink}` : "/cat-dashboard"}
                    aria-label="Ver análisis por categoría"
                    title="Ver análisis por categoría"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)] text-[var(--color-primary-strong)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--color-primary)]/10"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M4 20V10M10 20V4M16 20v-7M22 20H2"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                  </Link>
                </div>
                {showMobileSummary && <div className="mt-3">{statCards}</div>}
              </div>

              <div className="hidden md:block">
                <div className="mb-3 flex items-center justify-between">
                  <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Resumen</h2>
                  <Link
                    to={monthForLink ? `/cat-dashboard?month=${monthForLink}` : "/cat-dashboard"}
                    className="text-xs text-[var(--color-primary-strong)] hover:underline"
                  >
                    Ver análisis por categoría →
                  </Link>
                </div>
                {statCards}
              </div>
            </>
          );
        })()}

      <div
        aria-busy={isFetching && !isLoading}
        className={`card overflow-hidden transition-opacity ${
          isFetching && !isLoading ? "opacity-60" : ""
        }`}
      >
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-[var(--color-surface)] border-b border-[var(--border-color)]">
              <tr>
                <th className="w-12 px-0 py-1 text-center">
                  <SelectAllCheckbox
                    checked={allVisibleSelected}
                    indeterminate={someVisibleSelected}
                    onChange={(checked) =>
                      setSelectedIds(
                        checked ? new Set(expenses.map((expense) => expense.id)) : new Set(),
                      )
                    }
                    label={
                      allVisibleSelected
                        ? "Deseleccionar los gastos visibles"
                        : "Seleccionar los gastos visibles"
                    }
                  />
                </th>
                <SortableHeader
                  field="date"
                  label="Fecha"
                  className={thClass("date") + " hidden sm:table-cell"}
                  sort={sort}
                  onSort={handleSort}
                />
                <th className="px-4 py-3 text-left text-xs font-medium text-[var(--text-secondary)] uppercase">
                  Descripción
                </th>
                <SortableHeader
                  field="category"
                  label="Categoría"
                  className={thClass("category") + " hidden sm:table-cell"}
                  sort={sort}
                  onSort={handleSort}
                />
                <th className="px-3 py-3 text-left text-xs font-medium text-[var(--text-secondary)] uppercase hidden md:table-cell">
                  Cuenta
                </th>
                <SortableHeader
                  field="amount"
                  label="Monto"
                  className={thClass("amount")}
                  sort={sort}
                  onSort={handleSort}
                />
                <th className="w-12 px-1 py-3">
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-color)]">
              {isLoading ? (
                [...Array(8)].map((_, i) => (
                  <tr key={i}>
                    <td colSpan={7}>
                      <SkeletonRow />
                    </td>
                  </tr>
                ))
              ) : expenses.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-4">
                    <EmptyState
                      icon="list"
                      title={
                        activeFiltersCount > 0 ? "Sin resultados" : "No hay gastos registrados"
                      }
                      description={
                        activeFiltersCount > 0
                          ? "No hay gastos que coincidan con estos filtros"
                          : "Creá un gasto para empezar a trackear tus gastos"
                      }
                      action={
                        activeFiltersCount > 0
                          ? { label: "Limpiar filtros", onClick: clearFilters }
                          : {
                              label: "Crear gasto",
                              onClick: () => setEditing(null),
                            }
                      }
                    />
                  </td>
                </tr>
              ) : (
                (() => {
                  const isDateSort = sort.field === "date";
                  let lastDate = "";
                  return sortedExpenses.map((exp) => {
                    const missing = hasMissingData(exp);
                    const showDateHeader = isDateSort && exp.date !== lastDate;
                    if (showDateHeader) lastDate = exp.date;
                    return (
                      <Fragment key={exp.id}>
                        {showDateHeader && (
                          <tr key={`date-${exp.date}`}>
                            <td
                              colSpan={7}
                              className="px-4 py-2 text-xs font-medium text-[var(--text-tertiary)] bg-[var(--color-base-alt)]"
                            >
                              {formatDateDMY(exp.date)}
                            </td>
                          </tr>
                        )}
                        <tr
                          key={exp.id}
                          className={`group transition-colors hover:bg-[var(--color-base-alt)]/30 ${
                            selectedIds.has(exp.id)
                              ? "bg-[var(--color-primary)]/10 shadow-[inset_3px_0_0_var(--color-primary)]"
                              : ""
                          }`}
                          style={missing ? { borderLeft: "3px solid #f6d32d" } : undefined}
                        >
                          <td className="w-12 px-0 py-1 text-center">
                            <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
                              <input
                                type="checkbox"
                                checked={selectedIds.has(exp.id)}
                                onClick={(e) => toggleRowSelection(exp.id, e.shiftKey)}
                                onChange={() => {}}
                                aria-label={`Seleccionar ${exp.description}`}
                                className="h-4 w-4 cursor-pointer accent-[var(--color-primary)]"
                              />
                            </label>
                          </td>
                          {isDateSort ? (
                            <td className="px-4 py-3 hidden sm:table-cell" />
                          ) : (
                            <td className="px-4 py-3 hidden sm:table-cell text-[var(--text-tertiary)] whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailExpense(exp);
                                }}
                                className="text-left hover:text-primary transition"
                              >
                                {formatDateDMY(exp.date)}
                              </button>
                            </td>
                          )}
                          <td className="px-4 py-3 max-w-0 w-full">
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-7 h-7 rounded-full flex items-center justify-center text-sm flex-shrink-0"
                                style={{
                                  backgroundColor: (exp.category_color || "#6b7280") + "20",
                                }}
                              >
                                {getCategoryIcon(exp.category_name) ? (
                                  <SymbolicIcon
                                    name={getCategoryIcon(exp.category_name)!}
                                    size={14}
                                  />
                                ) : (
                                  <span
                                    className="w-2 h-2 rounded-full"
                                    style={{ backgroundColor: exp.category_color || "#6b7280" }}
                                  />
                                )}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setDetailExpense(exp);
                                }}
                                aria-label={`Abrir detalle de ${exp.description}`}
                                className="text-left hover:text-primary transition flex flex-col sm:flex-row items-start gap-1 sm:gap-2 min-w-0 flex-1"
                              >
                                {!isDateSort && (
                                  <span className="sm:hidden text-xs text-[var(--text-tertiary)] shrink-0">
                                    {exp.date.slice(8, 10)}/{exp.date.slice(5, 7)}
                                  </span>
                                )}
                                <span className="flex items-center gap-1 min-w-0 max-w-full">
                                  <span className="text-[var(--text-primary)] sm:truncate">
                                    {titleCase(exp.description)}
                                  </span>
                                  {exp.installment_number && exp.installment_total && (
                                    <span className="inline-flex items-center gap-0.5 text-xs px-1.5 py-0.5 rounded-full border border-[var(--color-primary)] text-[var(--color-primary-strong)] shrink-0 font-medium">
                                      <SymbolicIcon name="installments" size={10} />
                                      {exp.installment_number}/{exp.installment_total}
                                    </span>
                                  )}
                                </span>
                              </button>
                            </div>
                            {/* Mobile: category + cuenta chip + otros tags under title */}
                            <div className="text-xs flex gap-1.5 items-center flex-wrap md:hidden">
                              {exp.category_name ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setQuickEdit({ expenseId: exp.id, type: "category", rect });
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium hover:ring-1 hover:ring-[var(--color-primary)]/40 transition"
                                  style={{
                                    backgroundColor: (exp.category_color || "#9a9996") + "1F",
                                    color: "var(--text-primary)",
                                  }}
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: exp.category_color || "#9a9996" }}
                                  />
                                  {exp.category_name}
                                </button>
                              ) : null}
                              {(() => {
                                const cuentaTag = exp.tags?.find((t) => t.group_name === "cuenta");
                                return cuentaTag ? (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      setQuickEdit({ expenseId: exp.id, type: "cuenta", rect });
                                    }}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs hover:ring-1 hover:ring-[var(--color-primary)]/40 transition"
                                    style={{
                                      backgroundColor: cuentaTag.color + "1F",
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: cuentaTag.color }}
                                    />
                                    {cuentaTag.name}
                                  </button>
                                ) : null;
                              })()}
                              {exp.tags
                                ?.filter(
                                  (tag: { group_name?: string }) =>
                                    tag.group_name !== "categoria" && tag.group_name !== "cuenta",
                                )
                                .map((tag: { id: number; name: string; color: string }) => (
                                  <span
                                    key={tag.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
                                    style={{
                                      backgroundColor: tag.color + "1F",
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: tag.color }}
                                    />
                                    {tag.name}
                                  </span>
                                ))}
                            </div>
                            {/* Desktop: otros tags only (cuenta is in its own column) */}
                            <div className="text-xs gap-1.5 items-center hidden md:flex flex-wrap">
                              {exp.tags
                                ?.filter(
                                  (tag: { group_name?: string }) =>
                                    tag.group_name !== "categoria" && tag.group_name !== "cuenta",
                                )
                                .map((tag: { id: number; name: string; color: string }) => (
                                  <span
                                    key={tag.id}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs"
                                    style={{
                                      backgroundColor: tag.color + "1F",
                                      color: "var(--text-primary)",
                                    }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                      style={{ backgroundColor: tag.color }}
                                    />
                                    {tag.name}
                                  </span>
                                ))}
                            </div>
                          </td>
                          <td className="px-4 py-3 hidden sm:table-cell">
                            {exp.category_name ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setQuickEdit({ expenseId: exp.id, type: "category", rect });
                                }}
                                className="inline-flex items-center gap-1.5 px-2 py-1 rounded text-xs font-medium max-w-[110px] hover:ring-1 hover:ring-[var(--color-primary)]/40 transition"
                                style={{
                                  backgroundColor: (exp.category_color || "#9a9996") + "1F",
                                  color: "var(--text-primary)",
                                }}
                                title="Cambiar categoría"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                  style={{ backgroundColor: exp.category_color || "#9a9996" }}
                                />
                                <span className="truncate">{exp.category_name}</span>
                              </button>
                            ) : showSuggestions && suggestionsByExpenseId.has(exp.id) ? (
                              <span className="inline-flex items-center gap-1.5">
                                <span className="text-[var(--text-tertiary)]">—</span>
                                <button
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const s = suggestionsByExpenseId.get(exp.id)!;
                                    await approveSuggestion(s.id);
                                    invalidate();
                                    refetchSuggestions();
                                  }}
                                  className={`px-2 py-1 rounded text-xs font-medium transition ${
                                    suggestionsByExpenseId.get(exp.id)!.confidence >= 0.7
                                      ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20"
                                      : "bg-purple-500/5 text-purple-400/70 dark:text-purple-500/50 hover:bg-purple-500/10"
                                  }`}
                                  title={`Sugerencia: ${
                                    suggestionsByExpenseId.get(exp.id)!.parent_name
                                      ? suggestionsByExpenseId.get(exp.id)!.parent_name + " > "
                                      : ""
                                  }${
                                    suggestionsByExpenseId.get(exp.id)!.category_name
                                  } (${Math.round(
                                    suggestionsByExpenseId.get(exp.id)!.confidence * 100,
                                  )}%)`}
                                >
                                  ✨ {suggestionsByExpenseId.get(exp.id)!.category_name}
                                </button>
                                <button
                                  onClick={async (e) => {
                                    e.stopPropagation();
                                    const s = suggestionsByExpenseId.get(exp.id)!;
                                    await rejectSuggestion(s.id);
                                    refetchSuggestions();
                                  }}
                                  className="text-[var(--text-tertiary)] hover:text-red-500 transition text-xs"
                                  title="Descartar sugerencia"
                                >
                                  ✗
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setQuickEdit({ expenseId: exp.id, type: "category", rect });
                                }}
                                className="text-[var(--text-tertiary)] hover:text-[var(--text-primary)] transition text-xs px-1 py-0.5 rounded hover:bg-[var(--color-base-alt)]"
                                title="Asignar categoría"
                              >
                                —
                              </button>
                            )}
                          </td>
                          {/* Cuenta column */}
                          <td className="px-3 py-3 hidden md:table-cell">
                            {(() => {
                              const cuentaTag = exp.tags?.find((t) => t.group_name === "cuenta");
                              return cuentaTag ? (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setQuickEdit({ expenseId: exp.id, type: "cuenta", rect });
                                  }}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs hover:ring-1 hover:ring-[var(--color-primary)]/40 transition"
                                  style={{
                                    backgroundColor: cuentaTag.color + "1F",
                                    color: "var(--text-primary)",
                                  }}
                                  title="Cambiar cuenta"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full flex-shrink-0"
                                    style={{ backgroundColor: cuentaTag.color }}
                                  />
                                  <span className="truncate max-w-[90px]">{cuentaTag.name}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    setQuickEdit({ expenseId: exp.id, type: "cuenta", rect });
                                  }}
                                  className="text-[var(--text-tertiary)] text-xs hover:text-[var(--text-primary)] transition px-1 py-0.5 rounded hover:bg-[var(--color-base-alt)]"
                                  title="Asignar cuenta"
                                >
                                  —
                                </button>
                              );
                            })()}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailExpense(exp);
                              }}
                              className="text-right hover:text-primary transition"
                            >
                              <span
                                className={`font-semibold whitespace-nowrap ${
                                  exp.is_income
                                    ? "text-[var(--color-success)]"
                                    : "text-[var(--text-primary)]"
                                }`}
                              >
                                {formatMoney(exp.amount, exp.currency)}
                              </span>
                            </button>
                          </td>
                          <td className="px-1 py-3">
                            <ActionMenu
                              label={`Acciones para ${exp.description}`}
                              items={[
                                {
                                  label: "Ver detalle",
                                  icon: <SymbolicIcon name="search" size={14} />,
                                  onSelect: () => setDetailExpense(exp),
                                },
                                {
                                  label: "Editar gasto",
                                  icon: <SymbolicIcon name="pencil" size={14} />,
                                  onSelect: () => setEditing(exp),
                                },
                                {
                                  label: "Cambiar categoría",
                                  icon: <SymbolicIcon name="tag" size={14} />,
                                  onSelect: (rect) =>
                                    setQuickEdit({
                                      expenseId: exp.id,
                                      type: "category",
                                      rect,
                                    }),
                                },
                                {
                                  label: "Cambiar cuenta",
                                  icon: <SymbolicIcon name="card" size={14} />,
                                  onSelect: (rect) =>
                                    setQuickEdit({
                                      expenseId: exp.id,
                                      type: "cuenta",
                                      rect,
                                    }),
                                },
                                {
                                  label: "Eliminar gasto",
                                  icon: <SymbolicIcon name="trash" size={14} />,
                                  danger: true,
                                  onSelect: () =>
                                    setDeleteConfirm({
                                      id: exp.id,
                                      description: exp.description,
                                    }),
                                },
                              ]}
                            />
                          </td>
                        </tr>
                      </Fragment>
                    );
                  });
                })()
              )}
            </tbody>
          </table>
        </div>
      </div>

      {expenses.length > 0 && (
        <div className="flex items-center justify-between">
          <p className="text-xs text-[var(--text-secondary)]" aria-live="polite">
            {paginationLabel(expenses.length, expenseStats?.count)}
          </p>
          {hasMorePages(expenses.length, expenseStats?.count, visibleCount) && (
            <button
              onClick={() => setVisibleCount((prev) => prev + 100)}
              className="text-xs text-[var(--color-primary-strong)] hover:underline font-medium"
            >
              Ver más gastos
            </button>
          )}
        </div>
      )}

      {selectedCount > 0 && (
        <BulkActionBar
          count={selectedCount}
          summary={selectedSummary}
          pending={bulkPending}
          onCategory={(rect) => setBulkPicker({ type: "category", rect })}
          onCuenta={(rect) => {
            if (cuentaTags.length === 0) {
              showToast("No hay cuentas configuradas", "info", 4000, "bottom-center");
              return;
            }
            setBulkPicker({ type: "cuenta", rect });
          }}
          onTags={(rect) => {
            if (otrosTags.length === 0) {
              showToast("No hay etiquetas configuradas", "info", 4000, "bottom-center");
              return;
            }
            setBulkPicker({ type: "tags", rect });
          }}
          onExport={exportSelected}
          onDelete={() => setBulkDeleteConfirm(true)}
          onClear={() => setSelectedIds(new Set())}
        />
      )}

      {bulkPicker?.type === "category" && (
        <QuickEditPopover
          triggerRect={bulkPicker.rect}
          onClose={() => setBulkPicker(null)}
          searchPlaceholder="Buscar categoría…"
          clearLabel="Sin categoría"
          groups={categoryGroupOptions(categories)}
          onSelect={applyBulkCategory}
        />
      )}

      {bulkPicker?.type === "cuenta" && (
        <QuickEditPopover
          triggerRect={bulkPicker.rect}
          onClose={() => setBulkPicker(null)}
          searchPlaceholder="Buscar cuenta…"
          clearLabel="Sin cuenta"
          options={cuentaTags.map((tag) => ({
            value: String(tag.id),
            label: tag.name,
            color: tag.color,
          }))}
          onSelect={applyBulkCuenta}
        />
      )}

      {bulkPicker?.type === "tags" && (
        <BulkTagPicker
          triggerRect={bulkPicker.rect}
          tags={otrosTags}
          selectedExpenses={selectedExpenses}
          onApply={applyBulkTags}
          onClose={() => setBulkPicker(null)}
          isPending={bulkPending}
        />
      )}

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
