import { useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createExpense, deleteExpense, updateExpense } from "../api/client";
import type { Category, Expense, ExpenseCreate, Tag } from "../types";
import { expenseQueryKeys, invalidateExpenseQueries } from "../utils/expenseQueries";
import { formatMoney } from "../utils/format";
import { showToast } from "../utils/toast";
import { useUndoToast } from "./useUndoToast";
import type { SortDir, SortField } from "./useExpenseSort";

export interface QuickEditTarget {
  expenseId: number;
  type: "category" | "cuenta";
  rect: DOMRect;
}

interface Params {
  filterKey: string;
  visibleCount: number;
  serverSortKey: string;
  sort: { field: SortField; dir: SortDir };
  expenses: Expense[];
  categories: Category[];
  tags: Tag[];
  filterCategoryIds: number[];
  filterUncategorized: boolean;
  editing: Expense | null | undefined;
  setSaveError: (error: string | null) => void;
  setDetailExpense: (expense: Expense | null) => void;
  setEditing: (expense: Expense | null | undefined) => void;
  setQuickEdit: (target: QuickEditTarget | null) => void;
}

/**
 * Create/update/quick-edit/delete mutations for the expenses page, including
 * optimistic cache updates and the undoable delete flow.
 */
export function useExpenseMutations({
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
}: Params) {
  const queryClient = useQueryClient();
  const { show: showUndo } = useUndoToast();
  const pendingDeletes = useRef<
    Map<number, { timer: ReturnType<typeof setTimeout>; expense: Expense }>
  >(new Map());

  const invalidate = () => invalidateExpenseQueries(queryClient);

  const sortForRestore = (list: Expense[]) =>
    list.sort((a, b) =>
      sort.field === "amount"
        ? sort.dir === "asc"
          ? a.amount - b.amount
          : b.amount - a.amount
        : sort.dir === "asc"
          ? a.date.localeCompare(b.date)
          : b.date.localeCompare(a.date),
    );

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
          (old) => (old ? sortForRestore([...old, saved.expense]) : [saved.expense]),
        );
      }
      pendingDeletes.current.delete(id);
    },
  });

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
            sortForRestore([...existing, entry.expense]),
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

  return { createMut, updateMut, quickUpdateMut, handleDelete, handleSave };
}
