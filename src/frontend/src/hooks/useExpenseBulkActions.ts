import { useState } from "react";
import { bulkDeleteExpenses, bulkUpdateFields, bulkUpdateTags } from "../api/client";
import type { Expense } from "../types";
import { showToast } from "../utils/toast";

export interface BulkPickerState {
  type: "category" | "cuenta" | "tags";
  rect: DOMRect;
}

/**
 * Bulk actions for the current selection: category, cuenta (tag swap), tags and
 * delete. Each action reports its result through a toast and refreshes the list.
 */
export function useExpenseBulkActions({
  selectedExpenses,
  clearSelection,
  invalidate,
}: {
  selectedExpenses: Expense[];
  clearSelection: () => void;
  invalidate: () => void;
}) {
  const [bulkPicker, setBulkPicker] = useState<BulkPickerState | null>(null);
  const [bulkPending, setBulkPending] = useState(false);
  const [bulkDeleteConfirm, setBulkDeleteConfirm] = useState(false);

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
      clearSelection();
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
        clearSelection();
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

  return {
    bulkPicker,
    setBulkPicker,
    bulkPending,
    bulkDeleteConfirm,
    setBulkDeleteConfirm,
    applyBulkCategory,
    applyBulkCuenta,
    applyBulkTags,
    deleteSelected,
  };
}
