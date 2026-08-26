import { shoppableCandidates } from "@/lib/domain/shopping/shoppable";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { daysUntil } from "@/lib/domain/shopping/delivery";
import { formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";

function itemLabel(constraints: ConstraintSet): string {
  const bits = [constraints.audience, constraints.brand, constraints.productNoun || constraints.searchQuery]
    .filter(Boolean)
    .join(" ");
  if (constraints.productNoun === "kurta") {
    return constraints.audience === "women" ? "women's kurtis" : "kurtas";
  }
  return bits || "that";
}

function liveOnly(candidates: Candidate[]) {
  return shoppableCandidates(candidates);
}

function styleChip(candidates: Candidate[]) {
  for (const row of candidates) {
    const hit = row.product.name.match(
      /\b(black|white|navy|pink|red|blue|green|beige|cream|chiffon|cotton|silk|lace[- ]?up|oxford|bodycon|printed)\b/i
    );
    if (hit) return `Show the ${hit[1].toLowerCase()} one`;
  }
  return undefined;
}

export function recommendFollowUps(
  constraints: ConstraintSet,
  candidates: Candidate[]
): string[] {
  const live = liveOnly(candidates);
  if (live.length === 0) {
    const noun = constraints.productNoun || "that";
    return [
      constraints.brand ? `Show any ${noun}` : "Recommend something cheaper",
      "Recommend a nearby style",
      "Recommend again",
    ];
  }

  const stores = Array.from(
    new Set(live.map((row) => row.product.merchant).filter(Boolean))
  ) as string[];
  const cheapest = [...live].sort((a, b) => a.product.price - b.product.price)[0];
  const fastest = [...live].sort(
    (a, b) => (a.product.delivery_days ?? 9) - (b.product.delivery_days ?? 9)
  )[0];
  const chips: string[] = [];

  if (fastest?.product.merchant) {
    chips.push(`Need it faster from ${fastest.product.merchant}`);
  } else if (stores[0]) {
    chips.push(`Need it faster from ${stores[0]}`);
  }

  if (constraints.priceIntent === "around" && constraints.maxPrice) {
    chips.push(`Closer to ${Math.round(constraints.maxPrice)}`);
  } else if (constraints.maxPrice && constraints.maxPrice >= 200) {
    chips.push(`Keep it under ${Math.round(constraints.maxPrice)}`);
  } else if (cheapest && live.some((row) => row.product.price > cheapest.product.price) && cheapest.product.price >= 200) {
    chips.push(`Keep it under ${Math.round(cheapest.product.price)}`);
  } else {
    chips.push("Recommend something cheaper");
  }

  const style = styleChip(live);
  if (style && chips.length < 3) chips.push(style);
  if (live.length > 1 && chips.length < 3) chips.push("Compare these");

  return Array.from(new Set(chips)).slice(0, 3);
}

export function recommendReply(constraints: ConstraintSet, candidates: Candidate[]): string {
  const live = liveOnly(candidates);
  const label = itemLabel(constraints);
  if (live.length === 0) {
    return `Nothing purchasable matched ${label} just now. I can retry a nearby style, a later delivery window, or a slightly higher budget.`;
  }

  const shown = live.slice(0, 5);
  const hero = shown.find((candidate) => candidate.suitsYou) ?? shown[0];
  const pick = hero.product;
  const price = formatINR(pick.price);
  const store = pick.merchant || pick.ships_from;
  const why = hero.suitWhy || hero.reasoning;
  const tradeoff = hero.tradeoff ? ` Trade-off: ${hero.tradeoff}.` : "";
  let lead = "";
  if (constraints.deliverBy) {
    const by = new Date(`${constraints.deliverBy}T00:00:00`);
    if (daysUntil(by) < 0) {
      lead = `That date’s already passed, so I have no in-window listing to recommend. `;
    }
  }

  return `${lead}I'd go with ${shortProductTitle(pick.name)} at ${price}${
    store ? ` from ${store}` : ""
  } — ${why}.${tradeoff}`;
}
