import type { ReactNode } from "react";
import { useRef } from "react";

export interface RadioCardOption<T extends string> {
  value: T;
  label: string;
  description: string;
  icon: ReactNode;
}

interface RadioCardGroupProps<T extends string> {
  label: string;
  value: T;
  options: RadioCardOption<T>[];
  onChange: (value: T) => void;
  columns?: 2 | 3;
}

const FOCUS_RING =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary-strong)]";

/**
 * Radio group rendered as selectable cards.
 *
 * Keeps the native radio semantics through `role="radio"`/`aria-checked`, and
 * moves both selection and focus with the arrow keys.
 */
export default function RadioCardGroup<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
}: RadioCardGroupProps<T>) {
  const buttonRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const move = (direction: 1 | -1) => {
    const currentIndex = options.findIndex((option) => option.value === value);
    const nextIndex = (currentIndex + direction + options.length) % options.length;
    onChange(options[nextIndex].value);
    buttonRefs.current[nextIndex]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={`grid gap-2 ${columns === 2 ? "sm:grid-cols-2" : "sm:grid-cols-3"}`}
      onKeyDown={(event) => {
        if (event.key === "ArrowRight" || event.key === "ArrowDown") {
          event.preventDefault();
          move(1);
        }
        if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
          event.preventDefault();
          move(-1);
        }
      }}
    >
      {options.map((option, index) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttonRefs.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(option.value)}
            className={`flex min-h-[64px] items-center gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${FOCUS_RING} ${
              selected
                ? "border-[var(--color-primary-strong)] bg-[var(--color-primary)]/10"
                : "border-[var(--border-color)] bg-[var(--color-surface)] hover:bg-[var(--color-base-alt)]"
            }`}
          >
            <span
              aria-hidden="true"
              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                selected
                  ? "bg-[var(--color-primary)]/15 text-[var(--color-primary-strong)]"
                  : "bg-[var(--color-base-alt)] text-[var(--text-secondary)]"
              }`}
            >
              {option.icon}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-[var(--text-primary)]">
                {option.label}
              </span>
              <span className="block text-xs text-[var(--text-tertiary)]">
                {option.description}
              </span>
            </span>
          </button>
        );
      })}
    </div>
  );
}
