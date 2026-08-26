export type LocaleConfig = {
  currency: { code: string; symbol: string; locale: string; minorUnits: number };
  timezone: string;
  budgetPatterns: { cap: RegExp[]; around: RegExp[] };
  deliveryTerms: { today: RegExp; tomorrow: RegExp; urgent: RegExp };
  defaultCity: string;
  defaultPin: string;
};

export const LOCALE_IN: LocaleConfig = {
  currency: { code: "INR", symbol: "₹", locale: "en-IN", minorUnits: 100 },
  timezone: "Asia/Kolkata",
  budgetPatterns: {
    cap: [/(?:under|below|less than|max|budget of|within)\s*(?:rs\.?|inr)?\s*(\d[\d,]*)/i],
    around: [/(?:around|about|near|for|at)\s*(?:rs\.?|inr)?\s*(\d[\d,]*)/i],
  },
  deliveryTerms: {
    today: /\b(aaj|same day|today)\b/i,
    tomorrow: /\b(kal tak|kal|tomorrow|next[\s-]day)\b/i,
    urgent: /\b(urgent|asap|fast|quick|express|jaldi)\b/i,
  },
  defaultCity: "Bengaluru",
  defaultPin: "560001",
};

let currentLocale: LocaleConfig = LOCALE_IN;

export function getLocale(): LocaleConfig {
  return currentLocale;
}

export function setLocale(locale: LocaleConfig) {
  currentLocale = locale;
}

export function formatCurrency(amount: number): string {
  const { symbol, locale } = currentLocale.currency;
  return `${symbol}${amount.toLocaleString(locale)}`;
}
