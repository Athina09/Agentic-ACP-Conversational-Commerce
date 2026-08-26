import { formatCurrency, getLocale } from "@/lib/domain/locale";

export const STORE_NAME = "ACP Mart";
export const DEFAULT_PIN = getLocale().defaultPin;
export const DEFAULT_CITY = getLocale().defaultCity;
export const DEFAULT_SHIPPING_ADDRESS = "44 A, Original Well Street, Sattur";
export const FREE_DELIVERY_MIN_RUPEES = 499;
export const STANDARD_SHIPPING_RUPEES = 49;

export function formatINR(rupees: number): string {
  return formatCurrency(rupees);
}

export function discountPercent(price: number, mrp: number): number {
  if (mrp <= price) return 0;
  return Math.round(((mrp - price) / mrp) * 100);
}

export function deliveryDateLabel(deliveryDays: number): string {
  const days = Math.max(1, deliveryDays);
  const date = new Date();
  date.setDate(date.getDate() + days);

  if (days === 1) return "Tomorrow";
  if (days === 2) return "Day after tomorrow";

  return date.toLocaleDateString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  });
}
