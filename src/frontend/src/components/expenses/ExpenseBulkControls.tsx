import type { BulkPickerState } from "../../hooks/useExpenseBulkActions";
import type { Category, Expense, Tag } from "../../types";
import { categoryGroupOptions } from "../../utils/format";
import { showToast } from "../../utils/toast";
import BulkActionBar from "../BulkActionBar";
import BulkTagPicker from "../BulkTagPicker";
import QuickEditPopover from "../QuickEditPopover";

interface ExpenseBulkControlsProps {
  selectedCount: number;
  selectedSummary: string;
  selectedExpenses: Expense[];
  bulkPending: boolean;
  bulkPicker: BulkPickerState | null;
  onBulkPickerChange: (picker: BulkPickerState | null) => void;
  categories: Category[];
  cuentaTags: Tag[];
  otrosTags: Tag[];
  onBulkCategory: (value: string) => void;
  onBulkCuenta: (value: string) => void;
  onBulkTags: (addIds: number[], removeIds: number[]) => void;
  onExportSelected: () => void;
  onRequestBulkDelete: () => void;
  onClearSelection: () => void;
}

/** Floating bulk toolbar and its category/cuenta/tag pickers. */
export function ExpenseBulkControls({
  selectedCount,
  selectedSummary,
  selectedExpenses,
  bulkPending,
  bulkPicker,
  onBulkPickerChange,
  categories,
  cuentaTags,
  otrosTags,
  onBulkCategory,
  onBulkCuenta,
  onBulkTags,
  onExportSelected,
  onRequestBulkDelete,
  onClearSelection,
}: ExpenseBulkControlsProps) {
  return (
    <>
      {selectedCount > 0 && (
        <BulkActionBar
          count={selectedCount}
          summary={selectedSummary}
          pending={bulkPending}
          onCategory={(rect) => onBulkPickerChange({ type: "category", rect })}
          onCuenta={(rect) => {
            if (cuentaTags.length === 0) {
              showToast("No hay cuentas configuradas", "info", 4000, "bottom-center");
              return;
            }
            onBulkPickerChange({ type: "cuenta", rect });
          }}
          onTags={(rect) => {
            if (otrosTags.length === 0) {
              showToast("No hay etiquetas configuradas", "info", 4000, "bottom-center");
              return;
            }
            onBulkPickerChange({ type: "tags", rect });
          }}
          onExport={onExportSelected}
          onDelete={onRequestBulkDelete}
          onClear={onClearSelection}
        />
      )}

      {bulkPicker?.type === "category" && (
        <QuickEditPopover
          triggerRect={bulkPicker.rect}
          onClose={() => onBulkPickerChange(null)}
          searchPlaceholder="Buscar categoría…"
          clearLabel="Sin categoría"
          groups={categoryGroupOptions(categories)}
          onSelect={onBulkCategory}
        />
      )}

      {bulkPicker?.type === "cuenta" && (
        <QuickEditPopover
          triggerRect={bulkPicker.rect}
          onClose={() => onBulkPickerChange(null)}
          searchPlaceholder="Buscar cuenta…"
          clearLabel="Sin cuenta"
          options={cuentaTags.map((tag) => ({
            value: String(tag.id),
            label: tag.name,
            color: tag.color,
          }))}
          onSelect={onBulkCuenta}
        />
      )}

      {bulkPicker?.type === "tags" && (
        <BulkTagPicker
          triggerRect={bulkPicker.rect}
          tags={otrosTags}
          selectedExpenses={selectedExpenses}
          onApply={onBulkTags}
          onClose={() => onBulkPickerChange(null)}
          isPending={bulkPending}
        />
      )}
    </>
  );
}
