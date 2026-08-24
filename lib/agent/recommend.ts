import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
import { daysUntil } from "@/lib/agent/delivery";
import { formatINR } from "@/lib/india";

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
  return candidates.filter((row) => row.product.source === "quickcommerce");
}

function productBlurb(candidate: Candidate) {
  const pick = candidate.product;
  const bits = [
    pick.brand,
    pick.description
      ?.split(" · ")
      .map((part) => part.trim())
      .filter((part) => part && part.toLowerCase() !== pick.name.toLowerCase())
      .slice(0, 2)
      .join(" · "),
    pick.merchant,
    pick.eta ? `Get it ${pick.eta}` : null,
    pick.rating ? `${pick.rating.toFixed(1)}★` : null,
  ].filter(Boolean);
  return Array.from(new Set(bits)).join(" · ");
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
  _constraints: ConstraintSet,
  candidates: Candidate[]
): string[] {
  const live = liveOnly(candidates);
  if (live.length === 0) {
    return ["Recommend something cheaper", "Recommend a nearby style", "Recommend again"];
  }

  const stores = Array.from(
    new Set(live.map((row) => row.product.merchant).filter(Boolean))
  ) as string[];
  const cheapest = [...live].sort((a, b) => a.product.price - b.product.price)[0];
  const fastest = [...live].sort(
    (a, b) => (a.product.delivery_days ?? 9) - (b.product.delivery_days ?? 9)
  )[0];
  const chips: string[] = ["I'll take the one that suits me"];

  if (fastest?.product.merchant) {
    chips.push(`Need it faster from ${fastest.product.merchant}`);
  } else if (stores[0]) {
    chips.push(`Need it faster from ${stores[0]}`);
  }

  if (cheapest && live.some((row) => row.product.price > cheapest.product.price)) {
    chips.push(`Keep it under ${Math.round(cheapest.product.price)}`);
  } else if (fastest?.product.eta) {
    chips.push(`Delivery by ${fastest.product.eta}`);
  }

  const style = styleChip(live);
  if (style && chips.length < 3) chips.push(style);
  if (live.length > 1 && chips.length < 3) chips.push("Compare these");

  return Array.from(new Set(chips)).slice(0, 3);
}

export function recommendReply(
  constraints: ConstraintSet,
  candidates: Candidate[],
  _memory?: {
    lookingFor?: string;
    lastOrder?: string;
    lastPicks?: string[];
    pastChats?: string[];
    depth?: string;
    facts?: string[];
  }
): string {
  const live = liveOnly(candidates);
  const label = itemLabel(constraints);
  if (live.length === 0) {
    return `I couldn’t find live ${label} just now. Say recommend with a nearby style or budget and I’ll shop Quick Commerce again.`;
  }

  const hero = live.find((candidate) => candidate.suitsYou) ?? live[0];
  const pick = hero.product;
  const price = formatINR(pick.price);
  const store = pick.merchant || pick.ships_from;
  const blurb = productBlurb(hero);
  const next = live.find((row) => row.product.id !== pick.id);
  const why = hero.suitWhy ? ` ${hero.suitWhy}.` : "";
  let lead = "";
  if (constraints.deliverBy) {
    const by = new Date(`${constraints.deliverBy}T00:00:00`);
    if (daysUntil(by) < 0) {
      lead = `That date’s already passed, so these are the fastest live listings. `;
    } else if (pick.eta) {
      lead = `Live options aiming for ${pick.eta}. `;
    }
  }

  const nextBit = next
    ? ` Next: ${next.product.name} at ${formatINR(next.product.price)}${
        next.product.merchant ? ` from ${next.product.merchant}` : ""
      }${next.product.eta ? ` · ${next.product.eta}` : ""}.`
    : "";

  return `${lead}What actually suits you is ${pick.name} at ${price}${
    store ? ` from ${store}` : ""
  }.${blurb ? ` ${blurb}.` : ""}${why}${nextBit}`;
}
