import { afterEach, describe, expect, it, vi } from "vitest";
import { initTelegramWebApp } from "./telegramWebApp";

function installFakeTelegram(initData: string | null) {
  const webApp = {
    initData: initData ?? "",
    themeParams: {},
    colorScheme: "dark",
    ready: vi.fn(),
    expand: vi.fn(),
    close: vi.fn(),
    setHeaderColor: vi.fn(),
    setBackgroundColor: vi.fn(),
    setEmojiStatus: vi.fn(),
    enableClosingConfirmation: vi.fn(),
    onEvent: vi.fn(),
    offEvent: vi.fn(),
    BackButton: {
      show: vi.fn(),
      hide: vi.fn(),
      onClick: vi.fn(),
      offClick: vi.fn(),
    },
    HapticFeedback: {
      impactOccurred: vi.fn(),
      notificationOccurred: vi.fn(),
      selectionChanged: vi.fn(),
    },
  };

  Object.defineProperty(window, "Telegram", {
    value: { WebApp: webApp },
    configurable: true,
  });

  return webApp;
}

afterEach(() => {
  delete (window as unknown as { Telegram?: unknown }).Telegram;
  document.documentElement.classList.remove("tg-webapp", "dark");
  localStorage.clear();
});

describe("initTelegramWebApp", () => {
  it("marks the document as a Mini App even when initData is present", () => {
    installFakeTelegram("user=%7B%7D&auth_date=1&hash=abc");

    initTelegramWebApp();

    expect(document.documentElement).toHaveClass("tg-webapp");
  });

  it("keeps the safe-area class when the user chose a manual theme", () => {
    localStorage.setItem("theme", "light");
    installFakeTelegram("user=%7B%7D&auth_date=1&hash=abc");

    initTelegramWebApp();

    expect(document.documentElement).toHaveClass("tg-webapp");
  });
});
