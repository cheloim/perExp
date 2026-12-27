import { useState } from "react";
import type { BudgetEvent } from "../../types";
import SymbolicIcon from "../SymbolicIcon";
import { EventCard } from "./EventCard";

export default function BudgetEventsSection({
  events,
  currency,
  onDelete,
  onLinkExpenses,
  onClick,
}: {
  events: BudgetEvent[];
  currency: string;
  onDelete: (id: number) => void;
  onLinkExpenses: (event: BudgetEvent) => void;
  onClick: (event: BudgetEvent) => void;
}) {
  const [open, setOpen] = useState(false);
  if (events.length === 0) return null;
  return (
    <section
      aria-label="Eventos temporales"
      className="overflow-hidden rounded-xl border border-[var(--border-color)] bg-[var(--color-surface)]"
    >
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors hover:bg-[var(--color-base-alt)]"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]">
          <SymbolicIcon name="installments" size={16} />
          Eventos temporales
          <span className="rounded-full bg-[var(--color-base-alt)] px-2 py-0.5 text-xs font-medium text-[var(--text-tertiary)]">
            {events.length}
          </span>
        </span>
        <SymbolicIcon
          name="chevron"
          size={14}
          className={`text-[var(--text-tertiary)] transition-transform ${open ? "rotate-90" : ""}`}
        />
      </button>
      {open && (
        <div className="grid grid-cols-1 gap-4 border-t border-[var(--border-color)] p-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((event) => (
            <EventCard
              key={event.id}
              event={event}
              currency={currency}
              onDelete={onDelete}
              onLinkExpenses={onLinkExpenses}
              onClick={onClick}
            />
          ))}
        </div>
      )}
    </section>
  );
}
