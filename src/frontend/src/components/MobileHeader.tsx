import { Link } from "react-router-dom";
import { APP_NAME } from "../config";
import { sidebarIcons } from "./SidebarIcons";
import SymbolicIcon from "./SymbolicIcon";
import { useTheme } from "../context/ThemeContext";

interface MobileHeaderProps {
  unreadCount: number;
  onOpenUserPanel: () => void;
  onOpenNotifications: () => void;
  onBackToQuickView?: () => void;
}

/**
 * Mobile header — Adwaita HeaderBar pattern.
 *
 * Mobile only: on desktop the sidebar carries both the app identity and the
 * notification entry, so a header bar there would be two icons floating in an
 * otherwise empty strip.
 */
export default function MobileHeader({
  unreadCount,
  onOpenUserPanel,
  onOpenNotifications,
  onBackToQuickView,
}: MobileHeaderProps) {
  const appInitial = APP_NAME.trim().charAt(0).toUpperCase();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="md:hidden h-14 border-b border-[var(--border-color)] bg-sidebar flex items-center justify-between px-4 sticky top-0 z-20">
      {/* Left: back to Quick View + logo + app name */}
      <div className="flex items-center gap-2">
        {onBackToQuickView && (
          <button
            type="button"
            onClick={onBackToQuickView}
            aria-label="Volver a vista rápida"
            title="Volver a vista rápida"
            className="flex h-11 w-11 items-center justify-center rounded-md text-[var(--color-sidebar-icon)] hover:bg-[var(--color-base-alt)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
          >
            <span aria-hidden="true" className="text-xl leading-none">
              ‹
            </span>
          </button>
        )}
        <div
          className="w-8 h-8 rounded-lg bg-[var(--color-primary-strong)] flex items-center justify-center text-[var(--color-on-primary-strong)] text-sm font-bold"
          aria-hidden="true"
        >
          {appInitial}
        </div>
        <span className="text-sm font-semibold text-[var(--color-on-sidebar)] tracking-tight">
          {APP_NAME}
        </span>
      </div>

      {/* Right: notifications + account */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={toggleTheme}
          aria-pressed={theme === "dark"}
          aria-label="Cambiar tema"
          title={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          className="p-3 rounded-md text-[var(--color-sidebar-icon)] hover:bg-[var(--color-base-alt)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40"
        >
          <SymbolicIcon name={theme === "dark" ? "sun" : "moon"} size={20} />
        </button>
        <Link
          to="/notifications"
          title="Notificaciones"
          aria-label={`${unreadCount} notificaciones sin leer`}
          onClick={(event) => {
            event.preventDefault();
            onOpenNotifications();
          }}
          className="relative p-3 rounded-md text-[var(--color-sidebar-icon)] hover:bg-[var(--color-base-alt)] transition-colors"
        >
          <span className="w-5 h-5 block">{sidebarIcons.bell}</span>
          {unreadCount > 0 && (
            <span className="absolute top-1 right-1 bg-[#ed333b] text-white text-xs font-semibold rounded-full min-w-[18px] h-[18px] flex items-center justify-center px-0.5">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Link>
        <button
          onClick={onOpenUserPanel}
          aria-label="Mi cuenta"
          title="Mi cuenta"
          className="p-3 rounded-md text-[var(--color-sidebar-icon)] hover:bg-[var(--color-base-alt)] transition-colors"
        >
          <span className="w-5 h-5 block">{sidebarIcons.accountCircle}</span>
        </button>
      </div>
    </header>
  );
}
