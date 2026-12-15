/**
 * Telegram Mini App integration.
 *
 * Handles WebApp SDK initialization, theme sync, auto-login via initData,
 * BackButton, HapticFeedback, and closing confirmation.
 * https://core.telegram.org/bots/webapps
 */

import { storeToken, telegramWebAppLogin } from "../api/client";

// ── Types ──────────────────────────────────────────────────────────────────

interface ThemeParams {
  bg_color?: string;
  text_color?: string;
  hint_color?: string;
  link_color?: string;
  button_color?: string;
  button_text_color?: string;
  secondary_bg_color?: string;
  header_bg_color?: string;
  accent_text_color?: string;
  section_bg_color?: string;
  section_header_text_color?: string;
  subtitle_text_color?: string;
  destructive_text_color?: string;
}

interface TelegramWebApp {
  initData: string;
  initDataUnsafe: {
    user?: {
      id: number;
      first_name: string;
      last_name?: string;
      username?: string;
      language_code?: string;
    };
    auth_date?: string;
    hash?: string;
  };
  themeParams: ThemeParams;
  colorScheme: "light" | "dark";
  ready(): void;
  expand(): void;
  close(): void;
  setHeaderColor(color: string): void;
  setBackgroundColor(color: string): void;
  setEmojiStatus(emoji: string): void;
  enableClosingConfirmation(): void;
  onEvent(eventType: string, eventHandler: () => void): void;
  offEvent(eventType: string, eventHandler: () => void): void;
  BackButton: {
    show(): void;
    hide(): void;
    onClick(callback: () => void): void;
    offClick(callback: () => void): void;
  };
  HapticFeedback: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
}

declare global {
  interface Window {
    Telegram?: {
      WebApp: TelegramWebApp;
    };
  }
}

// ── Public API ──────────────────────────────────────────────────────────────

export function isTelegramWebApp(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get("miniapp") === "1") return true;
  // initData is required for auto-login — without it, we can't authenticate
  return typeof window !== "undefined" && !!window.Telegram?.WebApp?.initData;
}

/**
 * Fast check: are we *probably* inside Telegram?
 * Works before the async SDK script loads — checks URL hash and user agent.
 * Use this to decide whether to wait for the SDK.
 */
export function isLikelyTelegram(): boolean {
  if (typeof window === "undefined") return false;
  if (window.Telegram?.WebApp) return true;
  const ua = navigator.userAgent || "";
  if (ua.indexOf("Telegram") !== -1) return true;
  if (window.location.hash && window.location.hash.indexOf("tgWebAppData") !== -1) return true;
  const params = new URLSearchParams(window.location.search);
  if (params.get("tgWebAppData")) return true;
  return false;
}

export function isDarkMode(): boolean {
  const params = new URLSearchParams(window.location.search);
  if (params.get("dark") === "1") return true;
  if (window.Telegram?.WebApp?.colorScheme === "dark") return true;
  return document.documentElement.classList.contains("dark");
}

export function getTelegramWebApp(): TelegramWebApp | null {
  return window.Telegram?.WebApp ?? null;
}

export function initTelegramWebApp(): void {
  const wa = window.Telegram?.WebApp;
  if (!wa) return;

  wa.ready();
  wa.expand();
  wa.enableClosingConfirmation();

  applyTelegramTheme();
  wa.onEvent("themeChanged", applyTelegramTheme);
}

export async function telegramAutoLogin(): Promise<boolean> {
  const wa = window.Telegram?.WebApp;
  if (!wa?.initData) {
    console.warn("[TG-SSO] No initData available from Telegram SDK");
    return false;
  }

  console.log("[TG-SSO] initData present, length:", wa.initData.length);
  const existingToken = localStorage.getItem("auth_token");

  // Already authenticated — try to auto-link Telegram if not linked yet
  if (existingToken) {
    console.log("[TG-SSO] User already authenticated, attempting auto-link");
    try {
      await telegramWebAppLink(wa.initData);
      console.log("[TG-SSO] Auto-link succeeded");
    } catch (e) {
      console.warn("[TG-SSO] Auto-link failed (may already be linked):", e);
    }
    return true;
  }

  // Not authenticated — try Telegram SSO login
  console.log("[TG-SSO] No token, attempting Telegram SSO login");
  try {
    const { access_token } = await telegramWebAppLogin(wa.initData);
    storeToken(access_token);
    console.log("[TG-SSO] Login succeeded");
    return true;
  } catch (e: unknown) {
    const detail =
      e && typeof e === "object" && "response" in e
        ? (e as { response?: { data?: { detail?: string } } }).response?.data?.detail
        : String(e);
    console.warn("[TG-SSO] Login failed:", detail);
    return false;
  }
}

/**
 * Link the current user's Telegram account via MiniApp initData.
 */
export async function telegramWebAppLink(initData: string): Promise<void> {
  const { telegramWebAppLink: linkApi } = await import("../api/client");
  await linkApi(initData);
}

// ── Theme ───────────────────────────────────────────────────────────────────

function applyTelegramTheme(): void {
  const wa = window.Telegram?.WebApp;
  if (!wa) return;

  // Mark the document as a Mini App even when we keep our own theme tokens.
  // The CSS uses this class for the top safe area.
  const root = document.documentElement;
  root.classList.add("tg-webapp");

  // Don't override user's manual theme choice
  if (localStorage.getItem("theme")) return;

  // Skip Telegram theme in MiniApp — CSS class-based theme handles dark/light mode.
  // This prevents Telegram from overriding CSS variables that cause contrast issues
  // on KPI numbers, bottom bar icons, and other elements.
  if (wa.initData) return;

  const tp = wa.themeParams;
  if (!tp) return;
  const set = (v: string | undefined, prop: string) => {
    if (v) root.style.setProperty(prop, v);
  };

  // Semantic colors first (these don't conflict)
  set(tp.accent_text_color, "--color-primary");
  set(tp.button_text_color, "--color-on-primary");
  set(tp.destructive_text_color, "--color-danger");

  // Background / surface
  set(tp.bg_color, "--color-base");
  set(tp.bg_color, "--color-sidebar");
  set(tp.secondary_bg_color, "--color-base-alt");
  set(tp.section_bg_color, "--color-surface");
  set(tp.section_bg_color, "--color-base-container");

  // Text
  set(tp.text_color, "--text-primary");
  set(tp.text_color, "--color-on-surface");
  set(tp.text_color, "--color-on-sidebar");
  set(tp.subtitle_text_color, "--text-secondary");
  set(tp.hint_color, "--text-tertiary");
  set(tp.hint_color, "--color-sidebar-icon");

  // Border — derive from color scheme
  root.style.setProperty(
    "--border-color",
    wa.colorScheme === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.1)",
  );

  // Telegram's own chrome
  try {
    wa.setHeaderColor(tp.section_bg_color ?? tp.bg_color ?? "#ffffff");
    wa.setBackgroundColor(tp.bg_color ?? "#ffffff");
  } catch {
    // Non-critical
  }
}

// ── BackButton ──────────────────────────────────────────────────────────────

type BackButtonHandler = () => void;
let backHandlerRegistered: BackButtonHandler | null = null;

export function showBackButton(onClick: BackButtonHandler): void {
  const wa = window.Telegram?.WebApp;
  if (!wa?.BackButton) return;

  if (backHandlerRegistered) {
    wa.BackButton.offClick(backHandlerRegistered);
  }
  wa.BackButton.onClick(onClick);
  wa.BackButton.show();
  backHandlerRegistered = onClick;
}

export function hideBackButton(): void {
  const wa = window.Telegram?.WebApp;
  if (!wa?.BackButton) return;

  if (backHandlerRegistered) {
    wa.BackButton.offClick(backHandlerRegistered);
    backHandlerRegistered = null;
  }
  wa.BackButton.hide();
}

// ── HapticFeedback ──────────────────────────────────────────────────────────

export function hapticSuccess(): void {
  window.Telegram?.WebApp?.HapticFeedback.notificationOccurred("success");
}

export function hapticError(): void {
  window.Telegram?.WebApp?.HapticFeedback.notificationOccurred("error");
}

export function hapticLight(): void {
  window.Telegram?.WebApp?.HapticFeedback.impactOccurred("light");
}
