import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";

export interface ActionMenuItem {
  label: string;
  icon?: ReactNode;
  onSelect: (triggerRect: DOMRect) => void;
  danger?: boolean;
  disabled?: boolean;
}

interface ActionMenuProps {
  /** Accessible name for the trigger and the menu. */
  label: string;
  items: ActionMenuItem[];
  /** Optional trigger content. Defaults to the three-dot glyph. */
  trigger?: ReactNode;
  /** Which edge of the trigger the menu aligns to. */
  align?: "start" | "end";
  triggerClassName?: string;
  menuClassName?: string;
}

const MENU_WIDTH = 208;
const ITEM_HEIGHT = 38;
const VIEWPORT_GAP = 8;

/**
 * Small, always-visible row action menu.
 *
 * The trigger is a real 44x44 button. The menu is rendered in a fixed layer so
 * a table with `overflow-x-auto` cannot clip it, and it supports mouse, touch,
 * Escape and arrow-key navigation. It replaces hover-only edit/delete icons
 * that were invisible on touch devices.
 */
export default function ActionMenu({
  label,
  items,
  trigger,
  align = "end",
  triggerClassName = "",
  menuClassName = "",
}: ActionMenuProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((restoreFocus = false) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  // Position after render so the menu never flashes at the viewport corner.
  useLayoutEffect(() => {
    if (!open) return;
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;

    const height = items.length * ITEM_HEIGHT + VIEWPORT_GAP;
    const left = Math.max(
      VIEWPORT_GAP,
      Math.min(
        align === "end" ? rect.right - MENU_WIDTH : rect.left,
        window.innerWidth - MENU_WIDTH - VIEWPORT_GAP,
      ),
    );
    const below = rect.bottom + 4;
    const above = rect.top - height - 4;
    const top =
      below + height > window.innerHeight - VIEWPORT_GAP && above > VIEWPORT_GAP ? above : below;

    setPosition({ top, left });
  }, [align, items.length, open]);

  // Move focus into the menu once it is positioned.
  useEffect(() => {
    if (!open) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open, position.top, position.left]);

  // Close on outside pointer, scroll and resize. A stale fixed menu is worse
  // than a closed one.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      close();
    };
    const onViewportChange = () => close();
    document.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
  }, [close, open]);

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const buttons = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not([disabled])') ??
        [],
    );
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);

    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
      return;
    }
    if (event.key === "Tab") {
      // Return to the trigger; the browser's default Tab then leaves from
      // there instead of from a menu item that is about to unmount.
      close(true);
      return;
    }
    if (buttons.length === 0) return;

    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const next =
        event.key === "ArrowDown"
          ? (index + 1) % buttons.length
          : (index - 1 + buttons.length) % buttons.length;
      buttons[next]?.focus();
    } else if (event.key === "Home") {
      event.preventDefault();
      buttons[0]?.focus();
    } else if (event.key === "End") {
      event.preventDefault();
      buttons[buttons.length - 1]?.focus();
    }
  };

  const select = (item: ActionMenuItem) => {
    if (item.disabled) return;
    const rect = triggerRef.current?.getBoundingClientRect() ?? new DOMRect();
    setOpen(false);
    // A dialog opened from an item captures the active element as its
    // previouslyFocused. Keep that element on the row trigger, not on body.
    triggerRef.current?.focus();
    item.onSelect(rect);
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        className={`inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--text-tertiary)] transition-colors hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40 ${triggerClassName}`.trim()}
      >
        {trigger ?? (
          <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
            <circle cx="3" cy="8" r="1.4" />
            <circle cx="8" cy="8" r="1.4" />
            <circle cx="13" cy="8" r="1.4" />
          </svg>
        )}
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={label}
            onKeyDown={handleKeyDown}
            style={{ top: position.top, left: position.left, width: MENU_WIDTH }}
            className={`fixed z-[80] rounded-lg border border-[var(--border-color)] bg-[var(--color-surface)] p-1 shadow-lg ${menuClassName}`.trim()}
          >
            {items.map((item) => (
              <button
                key={item.label}
                type="button"
                role="menuitem"
                tabIndex={-1}
                disabled={item.disabled}
                onClick={() => select(item)}
                className={`flex min-h-9 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-[var(--color-base-alt)] focus-visible:bg-[var(--color-base-alt)] focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
                  item.danger ? "text-[var(--color-danger-text)]" : "text-[var(--text-primary)]"
                }`}
              >
                {item.icon && (
                  <span
                    className="flex h-4 w-4 flex-shrink-0 items-center justify-center"
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                )}
                <span className="truncate">{item.label}</span>
              </button>
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
