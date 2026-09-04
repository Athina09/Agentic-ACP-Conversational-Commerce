import { shoppableCandidates } from "@/lib/domain/shopping/shoppable";
import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { daysUntil } from "@/lib/domain/shopping/delivery";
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

function matchesStore(candidate: Candidate, store: string): boolean {
  return `${candidate.product.merchant ?? ""} ${candidate.product.ships_from ?? ""}`
    .toLowerCase()
    .includes(store.toLowerCase());
}

function styleChip(candidates: Candidate[], constraints: ConstraintSet) {
  for (const row of candidates) {
    const hit = row.product.name.match(
      /\b(black|white|navy|pink|red|blue|green|beige|cream|chiffon|cotton|silk|lace[- ]?up|oxford|loafer|bodycon|printed)\b/i
    );
    if (hit) {
      const token = hit[1].toLowerCase();
      if (token === "oxford" || token === "loafer") {
        return token === "oxford" ? "Loafers vs oxfords" : "Show oxfords instead";
      }
      return `${token} ones`;
    }
  }
  const noun = constraints.productNoun;
  if (noun === "shoes" || noun === "shoe") return "Loafers vs oxfords";
  return undefined;
}

export function recommendFollowUps(
  constraints: ConstraintSet,
  candidates: Candidate[]
): string[] {
  const live = liveOnly(candidates);
  if (live.length === 0) {
    const noun = constraints.productNoun || "that";
    const store = constraints.preferredMerchant;
    return [
      store ? `Search again on ${store}` : constraints.brand ? `Show any ${noun}` : "Something cheaper",
      store === "Amazon" ? "Look on Flipkart instead" : "Nearby style",
      "Recommend again",
    ];
  }

  const chips: string[] = [];
  const style = styleChip(live, constraints);
  if (style) chips.push(style);

  if (constraints.maxPrice && constraints.maxPrice >= 200) {
    chips.push(`Under ${Math.round(constraints.maxPrice)}`);
  } else {
    const cheapest = [...live].sort((a, b) => a.product.price - b.product.price)[0];
    if (cheapest && cheapest.product.price >= 500) {
      chips.push(`Under ${Math.round(cheapest.product.price)}`);
    } else {
      chips.push("Something cheaper");
    }
  }

  const noun = constraints.productNoun || "options";
  if (/\bshoe/.test(noun) || constraints.occasion === "interview") {
    if (!chips.some((c) => /loafer|oxford/i.test(c))) chips.push("Loafers vs oxfords");
  } else if (live.length > 1) {
    chips.push(`Compare these ${noun}`);
  }

  if (constraints.preferredMerchant && live.some((candidate) => matchesStore(candidate, constraints.preferredMerchant!))) {
    chips.push(`Only from ${constraints.preferredMerchant}`);
  } else if (live.some((row) => /amazon/i.test(row.product.merchant || ""))) {
    chips.push("Show Amazon ones");
  }

  return Array.from(new Set(chips)).slice(0, 3);
}

/** Short ChatGPT-style intro — ranking lives in the UI under the carousel. */
export function recommendReply(constraints: ConstraintSet, candidates: Candidate[]): string {
  const live = liveOnly(candidates);
  const label = itemLabel(constraints);
  if (live.length === 0) {
    const store = constraints.preferredMerchant;
    return store
      ? `Nothing purchasable matched ${label} on ${store} just now. I can try another store or a nearby title.`
      : `Nothing purchasable matched ${label} just now. I can retry a nearby style, a later delivery window, or a slightly higher budget.`;
  }

  const preferredMerchant = constraints.preferredMerchant;
  if (preferredMerchant && !live.some((candidate) => matchesStore(candidate, preferredMerchant))) {
    return `Couldn't find live ${label} listings on ${preferredMerchant} just now, so here are close alternatives from other stores:`;
  }

  if (constraints.deliverBy) {
    const by = new Date(`${constraints.deliverBy}T00:00:00`);
    if (daysUntil(by) < 0) {
      return `That date’s already passed, so I have no in-window listing to recommend.`;
    }
  }

  const occasion = constraints.occasion;
  if (occasion === "interview") {
    return `For interviews, go clean + simple + polished + comfortable. Here are a few solid picks:`;
  }
  if (occasion === "wedding" || occasion === "festive") {
    return `Keeping it festive-ready without overcomplicating it — a few solid picks:`;
  }
  if (constraints.productNoun === "milk" || constraints.category === "grocery") {
    return `Quick grocery picks that match what you asked:`;
  }

  const hero = live.find((candidate) => candidate.suitsYou) ?? live[0];
  const why = hero.suitWhy || hero.reasoning;
  if (why && why.length < 80) {
    return `Here are a few solid picks — I'd start with ${shortProductTitle(hero.product.name)} (${why.toLowerCase()}).`;
  }
  return `Here are a few solid picks for ${label}:`;
}
