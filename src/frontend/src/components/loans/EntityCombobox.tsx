import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import SymbolicIcon from "../SymbolicIcon";

export interface EntityOption {
  value: string;
  label: string;
  description: string;
}

export const ENTITY_OPTIONS: EntityOption[] = [
  { value: "Banco Nación", label: "Banco Nación", description: "Banco público" },
  { value: "Banco Provincia", label: "Banco Provincia", description: "Banco público" },
  { value: "Banco Galicia", label: "Banco Galicia", description: "Banco privado" },
  { value: "Santander", label: "Santander", description: "Banco privado" },
  { value: "BBVA", label: "BBVA", description: "Banco privado" },
  { value: "Banco Hipotecario", label: "Banco Hipotecario", description: "Banco privado" },
  { value: "Banco Macro", label: "Banco Macro", description: "Banco privado" },
  { value: "Otra entidad", label: "Otra entidad", description: "Escribí el nombre" },
];

interface EntityComboboxProps {
  value: string;
  onChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  invalid?: boolean;
  id?: string;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/**
 * Searchable entity combobox with free text.
 *
 * It follows the ARIA combobox pattern: focus stays in the input and the
 * active option is announced through `aria-activedescendant`. Typing anything
 * that is not in the list is valid too; the bank list only saves keystrokes.
 */
export default function EntityCombobox({
  value,
  onChange,
  inputRef,
  invalid = false,
  id,
}: EntityComboboxProps) {
  const listboxId = useId().replace(/:/g, "");
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const filtered = useMemo(() => {
    const query = value.trim().toLowerCase();
    const matches = ENTITY_OPTIONS.filter((option) => {
      if (option.value === "Otra entidad") return false;
      if (!query) return true;
      return `${option.label} ${option.description}`.toLowerCase().includes(query);
    });
    // "Otra entidad" is the explicit free-text escape hatch, always available.
    return [...matches, ENTITY_OPTIONS[ENTITY_OPTIONS.length - 1]];
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    return () => document.removeEventListener("mousedown", handlePointerDown);
  }, [open]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [value]);

  const optionId = (index: number) => `${listboxId}-option-${index}`;

  const select = (option: EntityOption) => {
    onChange(option.value === "Otra entidad" ? "" : option.value);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.min(current + 1, filtered.length - 1));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((current) => Math.max(current - 1, 0));
      return;
    }
    if (event.key === "Enter" && open && activeIndex >= 0) {
      event.preventDefault();
      const option = filtered[activeIndex];
      if (option) select(option);
      return;
    }
    if (event.key === "Escape" && open) {
      // The modal also listens for Escape. Closing the popover must not close
      // the whole dialog.
      event.stopPropagation();
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (event.key === "Tab") setOpen(false);
  };

  return (
    <div ref={containerRef} className="relative">
      <div className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-tertiary)]">
        <SymbolicIcon name="search" size={14} />
      </div>
      <input
        ref={inputRef}
        id={id}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listboxId}
        aria-autocomplete="list"
        aria-activedescendant={open && activeIndex >= 0 ? optionId(activeIndex) : undefined}
        aria-invalid={invalid || undefined}
        autoComplete="off"
        value={value}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        placeholder="Buscá o escribí una entidad…"
        className="input pl-9 pr-10"
      />
      <button
        type="button"
        aria-label={open ? "Ocultar entidades" : "Mostrar entidades"}
        aria-expanded={open}
        aria-controls={listboxId}
        onClick={() => {
          if (open) {
            setOpen(false);
            setActiveIndex(-1);
            return;
          }
          setOpen(true);
          inputRef?.current?.focus();
        }}
        className={`absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-[var(--text-tertiary)] hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)] ${FOCUS_RING}`}
      >
        <span
          aria-hidden="true"
          className={open ? "rotate-180 transition-transform" : "transition-transform"}
        >
          ▾
        </span>
      </button>

      {open && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Entidades"
          className="absolute left-0 right-0 top-full z-20 mt-1 max-h-60 overflow-y-auto rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)] py-1 shadow-lg"
        >
          {filtered.map((option, index) => {
            const selected = option.value === value;
            const active = index === activeIndex;
            return (
              <button
                key={option.value}
                id={optionId(index)}
                type="button"
                role="option"
                aria-selected={selected}
                tabIndex={-1}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => select(option)}
                onMouseEnter={() => setActiveIndex(index)}
                className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm ${
                  active
                    ? "bg-[var(--color-base-alt)] text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)]"
                }`}
              >
                <span className="font-medium">{option.label}</span>
                <span className="text-xs text-[var(--text-tertiary)]">{option.description}</span>
              </button>
            );
          })}
          {filtered.length === 1 && (
            <p className="px-3 py-2 text-xs text-[var(--text-tertiary)]">
              No encontramos coincidencias. Podés escribir el nombre igual.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
