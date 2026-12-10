import type { Tag } from "../types";

const PAYMENT_STOPWORDS = new Set([
  "ahorro",
  "banco",
  "caja",
  "compra",
  "con",
  "corriente",
  "credito",
  "cuenta",
  "de",
  "debito",
  "del",
  "el",
  "en",
  "la",
  "mi",
  "mis",
  "pago",
  "tarjeta",
]);

function stripCardDigits(value: string): string {
  return value.replace(/\b(?:x{2,}|\*{2,}|•{2,})\b/gi, " ").replace(/\b\d{2,}\b/g, " ");
}

function normalize(value: string): string {
  const text = stripCardDigits(value)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/mercadopago/g, "mercado pago")
    .replace(/americanexpress/g, "american express");
  return text.replace(/[^a-z0-9]+/g, " ").trim();
}

function tokens(value: string): Set<string> {
  return new Set(
    normalize(value)
      .split(/\s+/)
      .filter(Boolean)
      .filter((token) => !PAYMENT_STOPWORDS.has(token)),
  );
}

/**
 * Finds the single existing cuenta tag that matches a receipt card hint.
 *
 * Returns null when there is no overlap or when two tags score the same, so
 * the modal never preselects a payment method by guessing.
 */
export function matchPaymentTag(cardHint: string | null | undefined, tags: Tag[]): Tag | null {
  if (!cardHint?.trim()) return null;

  const hint = tokens(cardHint);
  if (hint.size === 0) return null;
  const normalizedHint = normalize(cardHint);

  const ranked = tags
    .filter((tag) => tag.group_name === "cuenta")
    .map((tag) => {
      const tagTokens = tokens(tag.name);
      const shared = [...hint].filter((token) => tagTokens.has(token));
      if (shared.length === 0) return { tag, score: 0 };

      let score = shared.length * 10;
      if ([...hint].every((token) => tagTokens.has(token))) score += 20;
      if ([...tagTokens].every((token) => hint.has(token))) score += 10;
      if (normalize(tag.name) === normalizedHint) score += 100;
      return { tag, score };
    })
    .filter((candidate) => candidate.score > 0)
    .sort((a, b) => b.score - a.score);

  if (ranked.length === 0) return null;
  if (ranked.length > 1 && ranked[1].score === ranked[0].score) return null;
  return ranked[0].tag;
}
