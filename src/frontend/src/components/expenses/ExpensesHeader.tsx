import SymbolicIcon from "../SymbolicIcon";
import PeriodNavigator from "../PeriodNavigator";
import PageHeader from "../ui/PageHeader";
import ActionMenu from "../ui/ActionMenu";
import { SavedViewsMenu } from "./SavedViewsMenu";

interface ExpensesHeaderProps {
  subtitle: string;
  month: string;
  onMonthChange: (next: string) => void;
  filtersExpanded: boolean;
  onToggleFilters: () => void;
  searchParams: URLSearchParams;
  onApplyView: (params: URLSearchParams) => void;
  onExportCsv: () => void;
  onNewExpense: () => void;
}

/**
 * Page header: on mobile it stays one compact row with the period navigator,
 * filters toggle, saved views and export; on desktop it shows the full actions.
 */
export function ExpensesHeader({
  subtitle,
  month,
  onMonthChange,
  filtersExpanded,
  onToggleFilters,
  searchParams,
  onApplyView,
  onExportCsv,
  onNewExpense,
}: ExpensesHeaderProps) {
  return (
    <PageHeader
      title="Gastos"
      subtitle={subtitle}
      className="max-md:flex-row max-md:items-start max-md:justify-between max-md:gap-2"
      actionsClassName="max-md:w-auto max-md:flex-nowrap"
      actions={
        <>
          <div className="flex items-center gap-1 md:hidden">
            <PeriodNavigator compact month={month} onChange={onMonthChange} />
            <button
              type="button"
              onClick={onToggleFilters}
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
            <SavedViewsMenu searchParams={searchParams} onApply={onApplyView} />
            <ActionMenu
              label="Más acciones de gastos"
              items={[
                {
                  label: "Exportar CSV",
                  icon: <SymbolicIcon name="upload" size={14} />,
                  onSelect: () => onExportCsv(),
                },
              ]}
            />
          </div>

          <div className="hidden items-center gap-2 md:flex">
            <PeriodNavigator month={month} onChange={onMonthChange} />
            <button
              onClick={onExportCsv}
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
            <button onClick={onNewExpense} className="gnome-btn-primary-round text-sm">
              <span className="text-base leading-none">+</span>
              <span>Nuevo gasto</span>
            </button>
          </div>
        </>
      }
    />
  );
}
