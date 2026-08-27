import type { ExchangeDetails, ReturnType } from "@/lib/returns/types";

export interface ParsedReturnIntent {
  isReturnOrExchange: boolean;
  type: ReturnType;
  orderId?: string;
  itemId?: string;
  reason: string;
  exchangeDetails?: ExchangeDetails;
  needsClarification: boolean;
  clarificationPrompt?: string;
  rawUtterance: string;
}

const RETURN_SIGNALS =
  /\b(return|refund|exchange|swap|doesn'?t fit|does not fit|too small|too big|too large|too tight|damaged|defective|send back|bring back|take back)\b/i;

const EXCHANGE_SIGNALS =
  /\b(exchange|swap|for a size|size \d+|size [xsml]|another size|different size|different color|instead)\b/i;

export function isReturnRequest(utterance: string): boolean {
  return RETURN_SIGNALS.test(utterance);
}

export function parseReturnIntent(
  utterance: string,
  context?: { lastOrder?: string; recentOrderIds?: string[] }
): ParsedReturnIntent {
  const text = utterance.trim();
  const lower = text.toLowerCase();

  if (!isReturnRequest(text)) {
    return {
      isReturnOrExchange: false,
      type: "return",
      reason: "",
      needsClarification: false,
      rawUtterance: utterance,
    };
  }

  const type: ReturnType = EXCHANGE_SIGNALS.test(lower) ? "exchange" : "return";

  // 1. Extract Order ID from utterance or context
  const orderIdMatch = text.match(/\b(chk_[a-zA-Z0-9_-]+)\b/i) || text.match(/#\s*([a-zA-Z0-9_-]+)/i);
  let orderId = orderIdMatch ? orderIdMatch[1] : undefined;

  if (!orderId && context?.lastOrder) {
    const lastOrderMatch = context.lastOrder.match(/\b(chk_[a-zA-Z0-9_-]+)\b/i);
    if (lastOrderMatch) orderId = lastOrderMatch[1];
  }

  // 2. Extract Reason
  let reason = "Item not as expected";
  if (/\b(doesn'?t fit|does not fit|too small|too big|too large|too tight|wrong size)\b/i.test(lower)) {
    reason = "Size / fit issue";
  } else if (/\b(damaged|broken|torn|scratched)\b/i.test(lower)) {
    reason = "Damaged on delivery";
  } else if (/\b(defective|not working|faulty)\b/i.test(lower)) {
    reason = "Defective product";
  } else if (/\b(wrong color|wrong item|different item)\b/i.test(lower)) {
    reason = "Received wrong item";
  } else if (/\b(change mind|don'?t want|dont want|no longer need)\b/i.test(lower)) {
    reason = "Changed mind";
  }

  // 3. Extract Exchange Details if exchange
  let exchangeDetails: ExchangeDetails | undefined;
  if (type === "exchange") {
    const sizeMatch = lower.match(/\bsize\s*([0-9]{1,2}|[xsml]{1,3}|xl|xxl)\b/i) || lower.match(/\bfor\s+(?:a\s+)?size\s*([0-9]{1,2}|[xsml]{1,3}|xl|xxl)\b/i);
    const colorMatch = lower.match(/\b(black|white|blue|red|green|brown|grey|gray|yellow|pink)\b/i);

    exchangeDetails = {
      desiredSize: sizeMatch ? sizeMatch[1].toUpperCase() : undefined,
      desiredColor: colorMatch ? colorMatch[1] : undefined,
      desiredVariant: sizeMatch ? `Size ${sizeMatch[1].toUpperCase()}` : colorMatch ? `Color ${colorMatch[1]}` : undefined,
    };
  }

  // 4. Clarification check
  let needsClarification = false;
  let clarificationPrompt: string | undefined;

  if (!orderId) {
    if (context?.recentOrderIds && context.recentOrderIds.length > 1) {
      needsClarification = true;
      clarificationPrompt = `You have multiple recent orders (${context.recentOrderIds.join(
        ", "
      )}). Which order would you like to ${type}?`;
    } else if (!context?.lastOrder) {
      needsClarification = true;
      clarificationPrompt = `I'd be happy to help with your ${type}! Could you share your Order ID (e.g. #chk_...) or purchase details?`;
    }
  }

  return {
    isReturnOrExchange: true,
    type,
    orderId,
    reason,
    exchangeDetails,
    needsClarification,
    clarificationPrompt,
    rawUtterance: utterance,
  };
}
