import { useEffect, useRef } from "react";
import { NavLink } from "react-router-dom";
import { sidebarIcons } from "./SidebarIcons";
import ImportUploadButton from "./ImportUploadButton";
import type { SidebarTab } from "./Sidebar";

interface MobileNavProps {
  tabs: SidebarTab[];
  showMore: boolean;
  onToggleMore: (show: boolean) => void;
}

/**
 * Mobile bottom navigation — Adwaita ViewSwitcherBar pattern
 * GNOME HIG: "switch to the bottom window edge if the window becomes too narrow"
 * Shows first 4 tabs + "Más" menu for remaining items.
 */
export default function MobileNav({ tabs, showMore, onToggleMore }: MobileNavProps) {
  const menuRef = useRef<HTMLDivElement>(null);

  // Close "Más" menu on Escape key (GNOME HIG: Esc = cancel)
  useEffect(() => {
    if (!showMore) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onToggleMore(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showMore, onToggleMore]);

  return (
    <nav
      className="md:hidden border-t border-[var(--border-color)] bg-sidebar flex items-stretch justify-around pb-safe pt-1 z-40 fixed inset-x-0 bottom-0 translate-y-[var(--browser-bottom-inset)]"
      role="navigation"
      aria-label="Navegación inferior"
    >
      {tabs.slice(0, 4).map((tab) => (
        <NavLink
          key={tab.path}
          to={tab.path}
          end={tab.exact}
          aria-label={tab.label}
          className={({ isActive }) => `
            flex min-h-11 min-w-[64px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs font-medium transition-colors
            ${isActive ? "text-[var(--color-primary-strong)]" : "text-[var(--color-sidebar-icon)]"}
          `}
        >
          {({ isActive }) => (
            <>
              <span
                className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
                  isActive ? "bg-[var(--color-primary)]/10" : ""
                }`}
              >
                <span className="flex h-5 w-5 items-center justify-center">
                  {sidebarIcons[tab.icon as keyof typeof sidebarIcons]}
                </span>
              </span>
              <span className="w-full truncate text-center">{tab.label.split(" ")[0]}</span>
            </>
          )}
        </NavLink>
      ))}

      {/* "Más" button — GNOME HIG: accessible overflow menu */}
      <div className="relative flex flex-1 justify-center" ref={menuRef}>
        <button
          onClick={() => onToggleMore(!showMore)}
          aria-expanded={showMore}
          aria-haspopup="menu"
          aria-label="Más opciones de navegación"
          className={`flex min-h-11 min-w-[64px] flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1 text-xs font-medium transition-colors ${
            showMore ? "text-[var(--color-primary-strong)]" : "text-[var(--color-sidebar-icon)]"
          }`}
        >
          <span
            className={`flex h-7 w-10 items-center justify-center rounded-full transition-colors ${
              showMore ? "bg-[var(--color-primary)]/10" : ""
            }`}
          >
            <span className="flex h-5 w-5 items-center justify-center">{sidebarIcons.more}</span>
          </span>
          <span className="w-full truncate text-center">Más</span>
        </button>

        {showMore && (
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => onToggleMore(false)}
              aria-hidden="true"
            />
            <div
              className="absolute bottom-full right-2 mb-2 bg-[var(--color-surface)] border border-[var(--border-color)] rounded-lg shadow-lg py-2 min-w-[200px] z-40"
              role="menu"
              aria-label="Menú de navegación adicional"
            >
              {tabs.slice(4).map((tab) => (
                <NavLink
                  key={tab.path}
                  to={tab.path}
                  end={tab.exact}
                  role="menuitem"
                  onClick={() => onToggleMore(false)}
                  className={({ isActive }) => `
                    flex min-h-11 items-center gap-3 px-4 py-2 text-sm transition-colors
                    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/40
                    ${
                      isActive
                        ? "bg-[var(--color-primary)]/10 font-semibold text-[var(--color-primary-strong)]"
                        : "text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                    }
                  `}
                >
                  <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
                    {sidebarIcons[tab.icon as keyof typeof sidebarIcons]}
                  </span>
                  <span>{tab.label}</span>
                </NavLink>
              ))}
              <ImportUploadButton variant="menu" />
              <NavLink
                to="/guide"
                role="menuitem"
                onClick={() => onToggleMore(false)}
                className={({ isActive }) => `
                  flex min-h-11 items-center gap-3 px-4 py-2 text-sm transition-colors
                  focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--color-primary)]/40
                  ${
                    isActive
                      ? "bg-[var(--color-primary)]/10 font-semibold text-[var(--color-primary-strong)]"
                      : "text-[var(--text-primary)] hover:bg-[var(--color-base-alt)]"
                  }
                `}
              >
                <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
                  {sidebarIcons.guide}
                </span>
                <span>Guía</span>
              </NavLink>
            </div>
          </>
        )}
      </div>
    </nav>
  );
}
