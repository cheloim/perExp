import { useEffect, useRef } from "react";

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Focusable descendants that can actually receive focus.
 *
 * `display:none` nodes match `FOCUSABLE` but cannot be focused — calling
 * `.focus()` on one is a silent no-op, which would make the trap appear to
 * swallow the keystroke while focus never moves. `getClientRects()` is empty
 * for them, so filtering on it keeps first/last trustworthy.
 */
const focusableIn = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    (el) => el.getClientRects().length > 0,
  );

/**
 * Open traps, oldest first. Only the newest dialog may handle Escape or Tab;
 * otherwise a nested confirmation would fight with its parent dialog for the
 * same keystroke.
 */
const trapStack: symbol[] = [];

export function useFocusTrap(isActive: boolean, onEscape?: () => void) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onEscapeRef = useRef(onEscape);

  // The dialog can re-render with a newer onClose (for example after the
  // form became dirty). Keep the trap's Escape handler pointing at the latest
  // callback instead of the one captured on mount.
  useEffect(() => {
    onEscapeRef.current = onEscape;
  });

  useEffect(() => {
    if (!isActive || !containerRef.current) return;

    const id = Symbol("focus-trap");
    trapStack.push(id);

    const container = containerRef.current;
    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (trapStack[trapStack.length - 1] !== id) return;

      if (e.key === "Escape") {
        onEscapeRef.current?.();
        return;
      }
      if (e.key !== "Tab") return;

      const focusable = focusableIn(container);
      if (focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      // Focus is somewhere outside the modal — usually still on the trigger
      // that opened it, before the component's own autofocus has run. Without
      // this branch neither guard below fires (`activeElement` matches neither
      // first nor last) and Tab walks straight out of the dialog, which is
      // precisely the escape the trap exists to prevent. Pull focus back in.
      if (!container.contains(document.activeElement)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
        return;
      }

      if (e.shiftKey) {
        if (document.activeElement === first) {
          e.preventDefault();
          last.focus();
        }
      } else if (document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("keydown", handleKeyDown);
      const index = trapStack.indexOf(id);
      if (index >= 0) trapStack.splice(index, 1);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
    };
  }, [isActive]);

  return containerRef;
}
