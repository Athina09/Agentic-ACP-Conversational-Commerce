const MONTHS: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11,
};

const MONTH_RE =
  "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";

export function startOfDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function monthIndex(raw: string): number | undefined {
  const key = raw.toLowerCase();
  if (key in MONTHS) return MONTHS[key];
  return MONTHS[key.slice(0, 3)];
}

export function parseDeliverByDate(text: string, now = new Date()): Date | undefined {
  const t = text.toLowerCase().replace(/(\d+)(st|nd|rd|th)/g, "$1");
  const dayFirst = t.match(new RegExp(`\\b(\\d{1,2})\\s+(${MONTH_RE})\\b`, "i"));
  const monthFirst = t.match(new RegExp(`\\b(${MONTH_RE})\\s+(\\d{1,2})\\b`, "i"));
  let day: number | undefined;
  let month: number | undefined;
  if (dayFirst) {
    day = Number(dayFirst[1]);
    month = monthIndex(dayFirst[2]);
  } else if (monthFirst) {
    month = monthIndex(monthFirst[1]);
    day = Number(monthFirst[2]);
  }
  if (!day || month == null || day < 1 || day > 31) return undefined;
  return new Date(now.getFullYear(), month, day);
}

export function daysUntil(date: Date, now = new Date()) {
  return Math.round((startOfDay(date).getTime() - startOfDay(now).getTime()) / 86400000);
}

export function toIsoDay(date: Date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function etaDate(
  product: { eta?: string; delivery_days?: number },
  now = new Date()
): Date {
  const eta = product.eta?.toLowerCase() ?? "";
  if (/\d+\s*min/.test(eta)) return startOfDay(now);
  if (/\b(tomorrow|kal)\b/.test(eta)) {
    const next = startOfDay(now);
    next.setDate(next.getDate() + 1);
    return next;
  }
  if (/\b(today|aaj)\b/.test(eta)) return startOfDay(now);
  const named = parseDeliverByDate(eta, now);
  if (named) return startOfDay(named);
  const days = Math.max(0, product.delivery_days ?? 2);
  const next = startOfDay(now);
  next.setDate(next.getDate() + Math.max(0, days - (days > 0 ? 1 : 0)));
  return next;
}

export function arrivesBy(
  product: { eta?: string; delivery_days?: number },
  by: Date,
  now = new Date()
) {
  return etaDate(product, now).getTime() <= startOfDay(by).getTime();
}

export function looksLikeDeliveryFollowUp(utterance: string) {
  const text = utterance.toLowerCase();
  return (
    /\b(deliver(?:y|ed)?|get it|need it|arrive)\s+(by|before|on)\b/.test(text) ||
    new RegExp(`\\bby\\s+\\d{1,2}(?:st|nd|rd|th)?\\s+(${MONTH_RE})\\b`, "i").test(text) ||
    new RegExp(`\\bby\\s+(${MONTH_RE})\\s+\\d{1,2}`, "i").test(text)
  );
}
