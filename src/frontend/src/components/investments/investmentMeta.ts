export const INVESTMENT_TYPES = [
  "Acción",
  "Cedear",
  "Bono",
  "Letra",
  "ON",
  "FCI",
  "Caución",
  "Plazo Fijo",
  "Otro",
];

export const BROKERS = ["InvertirOnline", "Portfolio Personal"];

const DEFAULT_TYPE_COLOR = "var(--gnome-gray-2)";

/**
 * Chart palette from the app tokens. These are the same hues used by the
 * phase 2 mocks; labels stay in the regular accessible text token.
 */
const TYPE_COLORS: Record<string, string> = {
  Acción: "var(--gnome-blue-4)",
  Cedear: "var(--gnome-purple-2)",
  Bono: "var(--gnome-blue-3)",
  Letra: "var(--gnome-green-4)",
  ON: "var(--gnome-green-5)",
  FCI: "var(--gnome-orange-2)",
  Caución: "var(--gnome-yellow-6)",
  "Plazo Fijo": "var(--gnome-orange-4)",
  Otro: "var(--gnome-gray-2)",
};

export const BROKER_COLORS = [
  "var(--gnome-blue-4)",
  "var(--gnome-gray-2)",
  "var(--gnome-purple-2)",
  "var(--gnome-green-4)",
  "var(--gnome-orange-2)",
];

export function typeColor(type?: string | null) {
  return TYPE_COLORS[type ?? ""] ?? DEFAULT_TYPE_COLOR;
}

export function fmtPct(pct: number) {
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`;
}
