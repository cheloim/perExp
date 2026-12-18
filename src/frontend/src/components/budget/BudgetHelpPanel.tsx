import { useNavigate } from "react-router-dom";
import { useFocusTrap } from "../../hooks/useFocusTrap";

export default function BudgetHelpPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const trapRef = useFocusTrap(true, onClose);
  const block = "mt-1 text-xs leading-relaxed text-[var(--text-secondary)]";
  const example =
    "mt-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--color-base)] px-2.5 py-2 text-xs text-[var(--text-secondary)]";

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" aria-hidden="true" onClick={onClose} />
      <div
        ref={trapRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="budget-help-title"
        className="relative w-full max-w-md overflow-y-auto border-l border-[var(--border-color)] bg-[var(--color-surface)] shadow-xl animate-slide-in"
      >
        <div className="sticky top-0 z-10 border-b border-[var(--border-color)] bg-[var(--color-surface)] px-5 py-4">
          <div className="flex items-center justify-between">
            <h2 id="budget-help-title" className="text-base font-semibold text-primary">
              Ayuda de presupuestos
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ayuda"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-base-alt)]"
            >
              ×
            </button>
          </div>
          <p className="adw-caption mt-0.5 text-[var(--text-tertiary)]">
            Lo esencial del plan mensual y del paraguas 20%.
          </p>
        </div>

        <div className="space-y-5 px-5 py-4">
          <section>
            <p className="text-sm font-semibold text-primary">
              Tres sobres: Necesidades, Gustos y 20%
            </p>
            <p className={block}>
              Cargás vos los tres montos mensuales. Los porcentajes se derivan de esos montos y la
              relación 50/30/20 es solo una guía orientativa, no una regla exacta.
            </p>
            <p className={example}>
              Ej: Necesidades $600.000 · Gustos $300.000 · Ahorro · 20% $100.000.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">El sobre manda</p>
            <p className={block}>
              Dentro de Necesidades y Gustos la suma de presupuestos por categoría no puede superar
              el monto del sobre. Si te pasás, el editor te avisa en vivo y te ofrece subir el sobre
              a lo asignado antes de guardar.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Ahorro · 20%</p>
            <p className={block}>
              Se mide de dos formas: lo asignado del mes contra la meta (registros manuales de
              Ahorro/Inversión + adelantos de capital de Créditos) y el acumulado histórico hasta el
              mes seleccionado, sin meta acumulada.
            </p>
            <p className={example}>
              Registrar un adelanto en Créditos suma automáticamente al 20% del mes. Las
              asignaciones manuales se pueden editar o eliminar.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Plan mensual con snapshots</p>
            <p className={block}>
              Editar el plan de un mes no reescribe meses anteriores. Los meses pasados quedan en
              solo lectura; el detalle del 20% permite registrar o corregir asignaciones dentro del
              rango permitido desde el inicio del plan.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Categorías y alertas</p>
            <p className={block}>
              El lápiz de cada fila edita el monto rápido. El clic en la fila abre el panel con
              gastos del mes, promedio, meses con datos, niveles de alerta, cambio de grupo y
              eliminación del presupuesto. Las alertas aplican solo a Necesidades y Gustos.
            </p>
          </section>

          <section>
            <p className="text-sm font-semibold text-primary">Armar el plan</p>
            <p className={block}>
              Si todavía no hay plan, “Armar plan del mes” abre el editor con los tres sobres en 0 y
              sugerencias por promedio. “Sin presupuesto” y “Eventos temporales” quedan como accesos
              secundarios plegados.
            </p>
          </section>

          <button
            type="button"
            onClick={() => {
              onClose();
              navigate("/guide/budgeting");
            }}
            className="text-xs font-medium text-[var(--color-primary-strong)] hover:underline"
          >
            Guía completa de presupuestos →
          </button>
        </div>
      </div>
    </div>
  );
}
