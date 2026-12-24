import { describe, it, expect } from "vitest";
import type { Notification } from "../types";
import { resolveNotificationTarget, getNotifActionLabel } from "./notifications";

function notif(over: Partial<Notification> & { type: string }): Notification {
  return {
    id: 1,
    title: "Título",
    body: "Cuerpo",
    read: false,
    created_at: new Date().toISOString(),
    data: {},
    ...over,
  } as Notification;
}

describe("getNotifActionLabel", () => {
  it("never labels a notification that has no destination", () => {
    const types = [
      "import_ready",
      "import_failed",
      "uncategorized_expense",
      "uncategorized_expenses",
      "category_suggestions",
      "auto_recurring_detected",
      "recurring_executed",
      "budget_warning",
      "monthly_report_ready",
      "monthly_report_queued",
      "group_invitation",
      "something_new",
    ];
    for (const type of types) {
      const n = notif({ type, data: {} });
      const hasTarget = resolveNotificationTarget(n) !== null;
      expect(getNotifActionLabel(n) !== null).toBe(hasTarget);
    }
  });
});
