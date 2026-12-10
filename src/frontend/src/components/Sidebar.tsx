import { NavLink } from "react-router-dom";
import { APP_NAME } from "../config";
import { sidebarIcons } from "./SidebarIcons";
import ImportUploadButton from "./ImportUploadButton";
import SymbolicIcon from "./SymbolicIcon";
import { useTheme } from "../context/ThemeContext";

export interface SidebarTab {
  path: string;
  label: string;
  icon: string;
  exact: boolean;
  tour?: string;
  /** Destinations in "Herramientas" instead of the primary list. */
  group?: "main" | "tools";
}

interface SidebarProps {
  tabs: SidebarTab[];
  unreadCount: number;
  pinned: boolean;
  onTogglePinned: () => void;
  userName?: string;
  onOpenUserPanel: () => void;
  onOpenNotifications: () => void;
  onOpenAssistant: () => void;
}

function SectionLabel({ pinned, children }: { pinned: boolean; children: React.ReactNode }) {
  return (
    <div
      className={
        pinned
          ? ""
          : "max-h-0 overflow-hidden opacity-0 transition-all duration-300 group-hover:max-h-10 group-hover:opacity-100 group-focus-within:max-h-10 group-focus-within:opacity-100"
      }
    >
      <p className="whitespace-nowrap px-3 pb-1.5 pt-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-tertiary)]">
        {children}
      </p>
    </div>
  );
}

/**
 * Desktop navigation sidebar — GNOME Adwaita NavigationSplitView pattern.
 *
 * Pinned, it is a 248 px column and the main content gives up that width.
 * Unpinned, it becomes a 64 px rail that expands over the page on hover or
 * keyboard focus; the page keeps its 64 px gutter, so the rail never reflows
 * content just because the pointer crossed it.
 */
export default function Sidebar({
  tabs,
  unreadCount,
  pinned,
  onTogglePinned,
  userName,
  onOpenUserPanel,
  onOpenNotifications,
  onOpenAssistant,
}: SidebarProps) {
  const mainTabs = tabs.filter((tab) => tab.group !== "tools");
  const toolTabs = tabs.filter((tab) => tab.group === "tools");
  const { theme, toggleTheme } = useTheme();

  const rowClass = (isActive: boolean) => `
    relative flex min-h-10 items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors duration-150
    focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40
    ${
      isActive
        ? "bg-[var(--color-primary)]/10 font-semibold text-[var(--color-primary-strong)]"
        : "font-medium text-[var(--color-sidebar-icon)] hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)]"
    }
  `;

  const labelVisibility = pinned
    ? "whitespace-nowrap"
    : "whitespace-nowrap opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100";

  const appInitial = APP_NAME.trim().charAt(0).toUpperCase();
  const accountInitial = (userName?.trim().charAt(0) || "M").toUpperCase();
  const accountName = userName?.trim() || "Mi cuenta";

  return (
    <aside
      className={`group fixed left-0 top-0 z-30 hidden h-full flex-col overflow-hidden border-r border-[var(--border-color)] bg-sidebar transition-all duration-300 md:flex ${
        pinned
          ? "w-[248px]"
          : "w-16 hover:w-[248px] hover:shadow-xl focus-within:w-[248px] focus-within:shadow-xl"
      }`}
      role="navigation"
      aria-label="Navegación principal"
    >
      {/* Header: identity + theme + pin */}
      <div className="relative flex h-16 flex-shrink-0 items-center gap-2 border-b border-[var(--border-color)] px-3">
        <div
          className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-[10px] bg-[var(--color-primary-strong)] text-sm font-bold text-[var(--color-on-primary-strong)] shadow-sm"
          aria-hidden="true"
        >
          {appInitial}
        </div>
        <div className={`min-w-0 flex-1 ${labelVisibility}`}>
          <p className="truncate text-sm font-semibold tracking-tight text-[var(--color-on-sidebar)]">
            {APP_NAME}
          </p>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-pressed={theme === "dark"}
          aria-label="Cambiar tema"
          title={theme === "dark" ? "Cambiar a tema claro" : "Cambiar a tema oscuro"}
          className={`h-8 w-8 flex-shrink-0 items-center justify-center rounded-md text-[var(--color-sidebar-icon)] transition-all duration-200 hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40 ${
            pinned ? "flex" : "hidden group-hover:flex group-focus-within:flex"
          }`}
        >
          <SymbolicIcon name={theme === "dark" ? "sun" : "moon"} size={18} />
        </button>
        <button
          type="button"
          onClick={onTogglePinned}
          aria-pressed={pinned}
          aria-label={pinned ? "Desfijar menú" : "Fijar menú"}
          title={pinned ? "Desfijar menú" : "Fijar menú"}
          className={`flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-primary)]/40 ${
            pinned
              ? "text-[var(--color-primary-strong)] hover:bg-[var(--color-primary)]/10"
              : "absolute right-2 top-1/2 -translate-y-1/2 text-[var(--color-sidebar-icon)] opacity-0 pointer-events-none hover:bg-[var(--color-base-alt)] hover:text-[var(--text-primary)] group-hover:pointer-events-auto group-hover:opacity-100 group-hover:static group-hover:translate-y-0 group-focus-within:pointer-events-auto group-focus-within:opacity-100 group-focus-within:static group-focus-within:translate-y-0"
          }`}
        >
          {pinned ? sidebarIcons.pin : sidebarIcons.pinOff}
        </button>
      </div>

      {/* Main navigation */}
      <nav className="scrollbar-none flex-1 overflow-y-auto px-2 py-3">
        <SectionLabel pinned={pinned}>Principal</SectionLabel>
        <div className="space-y-0.5">
          {mainTabs.map((tab) => (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.exact}
              title={tab.label}
              data-tour={tab.tour}
              className={({ isActive }) => rowClass(isActive)}
            >
              <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
                {sidebarIcons[tab.icon as keyof typeof sidebarIcons]}
              </span>
              <span className={`min-w-0 truncate ${labelVisibility}`}>{tab.label}</span>
            </NavLink>
          ))}
        </div>

        <SectionLabel pinned={pinned}>Avisos</SectionLabel>
        <div className="space-y-0.5">
          <NavLink
            to="/notifications"
            title="Notificaciones"
            aria-label={
              unreadCount > 0 ? `Notificaciones, ${unreadCount} sin leer` : "Notificaciones"
            }
            data-tour="sidebar-notifications"
            onClick={(event) => {
              // The bell opens the center in place; the route stays for links.
              event.preventDefault();
              onOpenNotifications();
            }}
            className={({ isActive }) => rowClass(isActive)}
          >
            {({ isActive }) => (
              <>
                <span className="relative flex h-5 w-5 flex-shrink-0 items-center justify-center">
                  <span className={isActive ? "text-[var(--color-sidebar-icon-active)]" : ""}>
                    {sidebarIcons.bell}
                  </span>
                  {unreadCount > 0 && (
                    <span
                      className={`absolute -right-1.5 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-[#ed333b] px-0.5 text-xs font-semibold text-white ${
                        pinned ? "hidden" : "group-hover:hidden group-focus-within:hidden"
                      }`}
                    >
                      {unreadCount > 9 ? "9+" : unreadCount}
                    </span>
                  )}
                </span>
                <span className={`min-w-0 truncate ${labelVisibility}`}>Notificaciones</span>
                {unreadCount > 0 && (
                  <span
                    className={`ml-auto h-5 min-w-[20px] items-center justify-center rounded-full bg-[#ed333b] px-1 text-xs font-semibold text-white ${
                      pinned ? "flex" : "hidden group-hover:flex group-focus-within:flex"
                    }`}
                  >
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                )}
              </>
            )}
          </NavLink>
        </div>

        <SectionLabel pinned={pinned}>Herramientas</SectionLabel>
        <div className="space-y-0.5">
          {toolTabs.map((tab) => (
            <NavLink
              key={tab.path}
              to={tab.path}
              end={tab.exact}
              title={tab.label}
              className={({ isActive }) => rowClass(isActive)}
            >
              <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
                {sidebarIcons[tab.icon as keyof typeof sidebarIcons]}
              </span>
              <span className={`min-w-0 truncate ${labelVisibility}`}>{tab.label}</span>
            </NavLink>
          ))}

          <button
            type="button"
            onClick={onOpenAssistant}
            title="Asistente"
            aria-label="Abrir asistente"
            className={`${rowClass(false)} w-full`}
          >
            <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
              {sidebarIcons.assistant}
            </span>
            <span className={`min-w-0 truncate text-left ${labelVisibility}`}>Asistente</span>
          </button>

          {/* ImportUploadButton owns its hover-only label. Pinned, there is no
              hover to reveal it, so the wrapper promotes the row to the same
              40 px layout as the rest of the navigation. */}
          <div
            className={[
              "[&_[data-tour=sidebar-import]]:min-h-10 [&_[data-tour=sidebar-import]]:gap-3",
              "[&_[data-tour=sidebar-import]]:px-3 [&_[data-tour=sidebar-import]]:py-2.5",
              pinned
                ? "[&_[data-tour=sidebar-import]_span:last-child]:w-auto [&_[data-tour=sidebar-import]_span:last-child]:opacity-100"
                : "",
            ].join(" ")}
          >
            <ImportUploadButton />
          </div>

          <NavLink
            to="/guide"
            title="Guía de usuario"
            data-tour="sidebar-guide"
            className={({ isActive }) => rowClass(isActive)}
          >
            <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center">
              {sidebarIcons.guide}
            </span>
            <span className={`min-w-0 truncate ${labelVisibility}`}>Guía</span>
          </NavLink>
        </div>
      </nav>

      {/* Footer: account */}
      <div className="flex flex-shrink-0 flex-col border-t border-[var(--border-color)] px-2 py-3">
        <button
          onClick={onOpenUserPanel}
          title="Mi cuenta"
          data-tour="sidebar-account"
          className={`${rowClass(false)} w-full`}
        >
          <span
            className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[var(--color-primary)]/10 text-xs font-semibold text-[var(--color-primary-strong)]"
            aria-hidden="true"
          >
            {accountInitial}
          </span>
          <span className={`min-w-0 flex-1 text-left ${labelVisibility}`}>
            <span className="block truncate text-sm font-medium text-[var(--text-primary)]">
              {accountName}
            </span>
            <span className="block truncate text-xs text-[var(--text-tertiary)]">Mi cuenta</span>
          </span>
          <span
            className={`flex-shrink-0 text-[var(--text-tertiary)] ${
              pinned ? "" : "hidden group-hover:flex group-focus-within:flex"
            }`}
          >
            {sidebarIcons.chevronRight}
          </span>
        </button>
      </div>
    </aside>
  );
}
