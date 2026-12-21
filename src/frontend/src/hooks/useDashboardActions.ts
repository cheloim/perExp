import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createExpense, updateExpense } from "../api/client";
import type { Category, Expense, ExpenseCreate, Tag } from "../types";
import type { QuickEditType } from "../components/dashboard/types";

export interface QuickEditState {
  expenseId: number;
  type: QuickEditType;
  rect: DOMRect;
}

interface UseDashboardActionsArgs {
  month: string;
  monthExpenses: Expense[];
  categoriesList: Category[];
  tagsList: Tag[];
}

/** Expense create/quick-update mutations and edit overlay state for the dashboard. */
export function useDashboardActions({
  month,
  monthExpenses,
  categoriesList,
  tagsList,
}: UseDashboardActionsArgs) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Expense | null | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [quickEdit, setQuickEdit] = useState<QuickEditState | null>(null);

  const createMut = useMutation({
    mutationFn: (data: ExpenseCreate) => createExpense(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["card-summary"] });
      queryClient.invalidateQueries({ queryKey: ["tag-summary"] });
      queryClient.invalidateQueries({ queryKey: ["expenses-month"] });
      queryClient.invalidateQueries({ queryKey: ["installments"] });
      queryClient.invalidateQueries({ queryKey: ["installments-monthly-load"] });
      queryClient.invalidateQueries({ queryKey: ["scheduled-expenses"] });
    },
  });

  const handleSave = async (data: ExpenseCreate) => {
    setSaveError(null);
    await createMut.mutateAsync(data);
  };

  const invalidateDashboard = () => {
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["card-summary"] });
    queryClient.invalidateQueries({ queryKey: ["tag-summary"] });
    queryClient.invalidateQueries({ queryKey: ["expenses-month"] });
    queryClient.invalidateQueries({ queryKey: ["uncategorized-count"] });
    queryClient.invalidateQueries({ queryKey: ["expenses-list"] });
  };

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
      const exp = monthExpenses.find((e) => e.id === id);
      const keepTagIds = (exp?.tags ?? [])
        .filter((t) => t.group_name !== "cuenta")
        .map((t) => t.id);
      const newTagIds = value != null ? [...keepTagIds, value] : keepTagIds;
      return updateExpense(id, { tag_ids: newTagIds });
    },
    onMutate: async ({ id, field, value }) => {
      await queryClient.cancelQueries({ queryKey: ["expenses-month", month] });
      const queryKey = ["expenses-month", month];
      const previous = queryClient.getQueryData<Expense[]>(queryKey);
      queryClient.setQueryData<Expense[]>(queryKey, (old) =>
        (old ?? []).map((e) => {
          if (e.id !== id) return e;
          if (field === "category_id") {
            const cat = categoriesList.find((c) => c.id === value);
            return {
              ...e,
              category_id: value,
              category_name: cat?.name ?? null,
              category_color: cat?.color ?? null,
            };
          }
          const keepTags = (e.tags ?? []).filter((t) => t.group_name !== "cuenta");
          const newTag = value != null ? tagsList.find((t) => t.id === value) : undefined;
          return { ...e, tags: newTag ? [...keepTags, newTag] : keepTags };
        }),
      );
      return { previous, queryKey };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(ctx.queryKey, ctx.previous);
      setSaveError("Error al actualizar");
    },
    onSettled: () => {
      invalidateDashboard();
      setQuickEdit(null);
    },
  });

  const openQuickEdit = (expenseId: number, type: QuickEditType, rect: DOMRect) => {
    setSaveError(null);
    setQuickEdit({ expenseId, type, rect });
  };

  return {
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
  };
}
