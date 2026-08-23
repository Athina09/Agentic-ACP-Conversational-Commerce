export const UCP_VERSION = "2026-04-08";
export const UCP_CURRENCY = "INR";

export type UcpCheckoutStatus =
  | "incomplete"
  | "ready_for_complete"
  | "completed"
  | "canceled";

export type UcpMessage = {
  type: "error" | "warning" | "info";
  code: string;
  path?: string;
  content: string;
  severity: "recoverable" | "unrecoverable";
};

export type UcpBuyer = {
  email?: string;
  first_name?: string;
  last_name?: string;
  full_name?: string;
};

export type UcpLineItemInput = {
  id?: string;
  item: { id: string };
  quantity: number;
};

export type UcpLineItem = {
  id: string;
  item: {
    id: string;
    title: string;
    price: number;
    image_url?: string;
  };
  quantity: number;
  totals: { type: string; amount: number }[];
};

export type UcpCheckoutSession = {
  ucp: {
    version: string;
    capabilities: Record<string, { version: string }[]>;
    payment_handlers: Record<string, unknown[]>;
  };
  id: string;
  status: UcpCheckoutStatus;
  messages: UcpMessage[];
  currency: string;
  line_items: UcpLineItem[];
  totals: { type: string; amount: number }[];
  buyer?: UcpBuyer;
  links: { type: string; url: string }[];
  payment: { instruments: unknown[] };
  continue_url?: string;
};

export type StoredCheckout = {
  session: UcpCheckoutSession;
};
