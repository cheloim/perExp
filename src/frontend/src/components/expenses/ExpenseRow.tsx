import type { SuggestionItem } from "../../api/client";
import type { Expense } from "../../types";
import { getCategoryIcon } from "../../utils/categoryIcon";
import { formatDateDMY, formatMoney, titleCase } from "../../utils/format";
import ActionMenu from "../ui/ActionMenu";
import SymbolicIcon from "../SymbolicIcon";

interface ExpenseRowProps {
  expense: Expense;
  isDateSort: boolean;
  selected: boolean;
  onToggleSelection: (id: number, shiftKey: boolean) => void;
  onOpenDetail: (expense: Expense) => void;
  onQuickEdit: (expenseId: number, type: "category" | "cuenta", rect: DOMRect) => void;
  onEdit: (expense: Expense) => void;
  onDelete: (expense: Expense) => void;
  showSuggestions: boolean;
  suggestion: SuggestionItem | undefined;
  onApproveSuggestion: (suggestion: SuggestionItem) => Promise<void> | void;
  onRejectSuggestion: (suggestion: SuggestionItem) => Promise<void> | void;
}

function hasMissingData(exp: Expense): boolean {
  return !exp.category_id;
}

/** One table row: selection, date/description, category, cuenta, amount and actions. */
export function ExpenseRow({
  expense: exp,
  isDateSort,
  selected,
  onToggleSelection,
  onOpenDetail,
  onQuickEdit,
  onEdit,
  onDelete,
  showSuggestions,
  suggestion,
  onApproveSuggestion,
  onRejectSuggestion,
}: ExpenseRowProps) {
  const missing = hasMissingData(exp);
  const suggestionForExpense = showSuggestions ? suggestion : undefined;

  return (
    <tr
      className={`group transition-colors hover:bg-[var(--color-base-alt)]/30 ${
        selected ? "bg-[var(--color-primary)]/10 shadow-[inset_3px_0_0_var(--color-primary)]" : ""
      }`}
      style={missing ? { borderLeft: "3px solid #f6d32d" } : undefined}
    >
      <td className="w-12 px-0 py-1 text-center">
        <label className="flex h-11 w-11 cursor-pointer items-center justify-center">
          <input
            type="checkbox"
            checked={selected}
            onClick={(e) => onToggleSelection(exp.id, e.shiftKey)}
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
              onOpenDetail(exp);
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
              <SymbolicIcon name={getCategoryIcon(exp.category_name)!} size={14} />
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
              onOpenDetail(exp);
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
                onQuickEdit(exp.id, "category", rect);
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
                  onQuickEdit(exp.id, "cuenta", rect);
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
              onQuickEdit(exp.id, "category", rect);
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
        ) : suggestionForExpense ? (
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[var(--text-tertiary)]">—</span>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                await onApproveSuggestion(suggestionForExpense);
              }}
              className={`px-2 py-1 rounded text-xs font-medium transition ${
                suggestionForExpense.confidence >= 0.7
                  ? "bg-purple-500/10 text-purple-600 dark:text-purple-400 hover:bg-purple-500/20"
                  : "bg-purple-500/5 text-purple-400/70 dark:text-purple-500/50 hover:bg-purple-500/10"
              }`}
              title={`Sugerencia: ${
                suggestionForExpense.parent_name ? suggestionForExpense.parent_name + " > " : ""
              }${suggestionForExpense.category_name} (${Math.round(
                suggestionForExpense.confidence * 100,
              )}%)`}
            >
              ✨ {suggestionForExpense.category_name}
            </button>
            <button
              onClick={async (e) => {
                e.stopPropagation();
                await onRejectSuggestion(suggestionForExpense);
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
              onQuickEdit(exp.id, "category", rect);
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
                onQuickEdit(exp.id, "cuenta", rect);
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
                onQuickEdit(exp.id, "cuenta", rect);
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
            onOpenDetail(exp);
          }}
          className="text-right hover:text-primary transition"
        >
          <span
            className={`font-semibold whitespace-nowrap ${
              exp.is_income ? "text-[var(--color-success)]" : "text-[var(--text-primary)]"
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
              onSelect: () => onOpenDetail(exp),
            },
            {
              label: "Editar gasto",
              icon: <SymbolicIcon name="pencil" size={14} />,
              onSelect: () => onEdit(exp),
            },
            {
              label: "Cambiar categoría",
              icon: <SymbolicIcon name="tag" size={14} />,
              onSelect: (rect) => onQuickEdit(exp.id, "category", rect),
            },
            {
              label: "Cambiar cuenta",
              icon: <SymbolicIcon name="card" size={14} />,
              onSelect: (rect) => onQuickEdit(exp.id, "cuenta", rect),
            },
            {
              label: "Eliminar gasto",
              icon: <SymbolicIcon name="trash" size={14} />,
              danger: true,
              onSelect: () => onDelete(exp),
            },
          ]}
        />
      </td>
    </tr>
  );
}
