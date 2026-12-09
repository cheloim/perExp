import type { ReactElement } from "react";

import SymbolicIcon from "../SymbolicIcon";

export interface TagChipProps {
  label: string;
  color: string;
  depth?: number;
  onActivate?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  className?: string;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

/**
 * Category/tag chip. The name is a button only when `onActivate` is provided;
 * edit and delete are separate sibling buttons, so the chip never nests
 * interactive elements.
 */
export default function TagChip({
  label,
  color,
  depth = 0,
  onActivate,
  onEdit,
  onDelete,
  className = "",
}: TagChipProps): ReactElement {
  const tint = color.trim()
    ? HEX_COLOR_RE.test(color.trim())
      ? `${color.trim()}1F`
      : `color-mix(in srgb, ${color.trim()} 12%, transparent)`
    : "transparent";

  const nameClass = `inline-flex min-w-0 items-center gap-1.5 rounded-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)] ${
    depth === 0 ? "font-medium" : ""
  }`;
  const nameContent = (
    <>
      {depth > 0 && (
        <span aria-hidden="true" className="shrink-0 text-xs text-[var(--text-tertiary)]">
          ↳
        </span>
      )}
      <span className="truncate">{label}</span>
    </>
  );
  const actionClass =
    "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]";

  return (
    <span
      className={`inline-flex min-h-9 max-w-full items-center gap-2 rounded-full px-3 py-1.5 text-sm text-[var(--text-primary)] ${
        depth > 0 ? "ml-4" : ""
      } ${className}`.trim()}
      style={{ backgroundColor: tint }}
    >
      <span
        aria-hidden="true"
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ backgroundColor: color }}
      />
      {onActivate ? (
        <button type="button" onClick={onActivate} className={nameClass}>
          {nameContent}
        </button>
      ) : (
        <span className={nameClass}>{nameContent}</span>
      )}
      {(onEdit || onDelete) && (
        <span className="flex shrink-0 items-center gap-0.5">
          {onEdit && (
            <button
              type="button"
              aria-label={`Editar ${label}`}
              onClick={onEdit}
              className={`${actionClass} text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)] hover:text-[var(--color-primary-strong)]`}
            >
              <SymbolicIcon name="pencil" size={14} />
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              aria-label={`Eliminar ${label}`}
              onClick={onDelete}
              className={`${actionClass} text-[var(--text-secondary)] hover:bg-[var(--color-base-alt)] hover:text-[var(--color-danger-text)]`}
            >
              <SymbolicIcon name="trash" size={14} />
            </button>
          )}
        </span>
      )}
    </span>
  );
}
