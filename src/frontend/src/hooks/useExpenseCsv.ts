import { getExpenses, type ExpenseFilterParams } from "../api/client";
import type { Expense } from "../types";

function buildCsv(rows: Expense[]): string {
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
}

function downloadCsv(rows: Expense[], filename: string) {
  const blob = new Blob(["\uFEFF" + buildCsv(rows)], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

/**
 * CSV export for the expenses page: the whole filtered dataset for the header
 * action, or just the selected rows for the bulk bar.
 */
export function useExpenseCsv({
  filterParams,
  orderParams,
  selectedExpenses,
}: {
  filterParams: ExpenseFilterParams;
  orderParams: Pick<ExpenseFilterParams, "sort" | "direction">;
  selectedExpenses: Expense[];
}) {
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

  return { exportCSV, exportSelected };
}
