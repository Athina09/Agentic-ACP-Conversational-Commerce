import type { Candidate } from "@/lib/domain/shopping/candidates";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import type { ShopperTaste } from "@/lib/domain/shopping/taste";
import type { Product } from "@/lib/domain/product";
import { discountPercent, formatINR } from "@/lib/domain/market";
import { shortProductTitle } from "@/lib/domain/product-title";
import { productMatchesColor } from "@/lib/domain/shopping/intent-extras";
import { getScoringConfig } from "@/lib/domain/shopping/scoring-config";

export type SuitPick = {
  productId: string;
  name: string;
  price: number;
  why: string;
};

function hay(product: Product) {
  return `${product.name} ${product.description} ${product.brand ?? ""}`.toLowerCase();
}

function containsSize(text: string, size: string) {
  const needle = size.trim().toLowerCase();
  if (!needle) return false;
  return new RegExp(`(?:^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:[^a-z0-9]|$)`, "i").test(
    text
  );
}

function etaMinutes(product: Product) {
  const eta = product.eta?.toLowerCase() ?? "";
  const mins = eta.match(/(\d+)\s*min/);
  if (mins) return Number(mins[1]);
  const hours = eta.match(/(\d+)\s*h/);
  if (hours) return Number(hours[1]) * 60;
  return Math.max(1, product.delivery_days || 3) * 24 * 60;
}

function clip(items: string[], limit = 3) {
  return Array.from(new Set(items.filter(Boolean))).slice(0, limit);
}

function verdictFor(
  product: Product,
  constraints: ConstraintSet,
  taste: ShopperTaste,
  pack: Product[]
): { pros: string[]; cons: string[]; suitScore: number } {
  const text = hay(product);
  const asked = `${constraints.rawUtterance} ${constraints.searchQuery}`.toLowerCase();
  const prices = pack.map((row) => row.price);
  const cheapest = Math.min(...prices);
  const fastest = Math.min(...pack.map(etaMinutes));
  const topRated = Math.max(...pack.map((row) => row.rating));
  const off = discountPercent(product.price, product.mrp);
  const speed = etaMinutes(product);
  const pros: string[] = [];
  const cons: string[] = [];
  const suitCfg = getScoringConfig().suitVerdict;
  let suit = suitCfg.initialScore;

  const askedCheap = /\b(cheaper|sasta|under|below|lowest|cheap|budget)\b/.test(asked);
  const around = constraints.priceIntent === "around";

  if (constraints.maxPrice && around) {
    const target = constraints.maxPrice;
    const dist = Math.abs(product.price - target) / target;
    if (dist <= 0.2) {
      pros.push(`Near your ${formatINR(target)} brief`);
      suit += suitCfg.nearBudget;
    } else if (product.price < target * 0.4) {
      cons.push("Much cheaper than you asked");
      suit += suitCfg.tooCheap;
    } else if (product.price > target * 1.15) {
      cons.push(`${formatINR(product.price - target)} over your ${formatINR(target)} brief`);
      suit += suitCfg.overBudget;
    }
  } else if (constraints.maxPrice && product.price <= constraints.maxPrice) {
    pros.push(`Fits ${formatINR(constraints.maxPrice)}`);
    suit += suitCfg.fitsCap;
  } else if (constraints.maxPrice && product.price > constraints.maxPrice) {
    cons.push(`${formatINR(product.price - constraints.maxPrice)} over budget`);
    suit += suitCfg.overCap;
  }

  if (product.price === cheapest && (askedCheap || (!around && taste.likesValue))) {
    pros.push("Lowest price here");
    suit += taste.likesValue ? suitCfg.lowestPriceValue : suitCfg.lowestPriceNormal;
  } else if (!around && product.price > cheapest * 1.35) {
    cons.push(`Costlier than ${formatINR(cheapest)}`);
    suit += taste.likesValue ? suitCfg.costlierValue : suitCfg.costlierNormal;
  }

  if (speed === fastest && product.eta) {
    pros.push(`Fastest — ${product.eta}`);
    suit += taste.likesSpeed ? suitCfg.fastestSpeed : suitCfg.fastestNormal;
  } else if (speed > fastest * 3) {
    cons.push("Slower than the others");
    suit += taste.likesSpeed ? suitCfg.slowerSpeed : suitCfg.slowerNormal;
  } else if (product.eta) {
    pros.push(`Get it in ${product.eta}`);
    suit += suitCfg.etaBonus;
  }

  if (product.rating === topRated && product.rating >= 4) {
    pros.push(`${product.rating.toFixed(1)}★ shoppers like it`);
    suit += suitCfg.topRated;
  } else if (product.rating < 3.8) {
    cons.push("Weaker reviews");
    suit += suitCfg.weakReviews;
  }

  if (off >= 10) {
    pros.push(`${off}% off MRP`);
    suit += suitCfg.discountBonus;
  }

  const brand = constraints.brand || taste.brands[0];
  if (brand && text.includes(brand)) {
    pros.push(`${brand[0].toUpperCase()}${brand.slice(1)} — what you keep asking for`);
    suit += suitCfg.brandMatch;
  }

  for (const dislike of taste.dislikes) {
    if (dislike && text.includes(dislike)) {
      cons.push(`You asked to skip ${dislike}`);
      suit -= 22;
    }
  }

  if (taste.colors.length && productMatchesColor(text, taste.colors)) {
    pros.push(`${taste.colors[0]} — your usual colour`);
    suit += 8;
  }

  if (taste.sizes.length) {
    const sizeHit = taste.sizes.some((size) => containsSize(text, size));
    if (sizeHit) {
      pros.push(`Size ${taste.sizes[0]} like your profile`);
      suit += 6;
    }
  }

  if (taste.styles.length) {
    const styleHit = taste.styles.find((style) => text.includes(style));
    if (styleHit) {
      pros.push(`${styleHit} — matches your style`);
      suit += 6;
    }
  }

  if (constraints.occasion && product.occasion_tags.includes(constraints.occasion)) {
    pros.push(`Right for ${constraints.occasion}`);
    suit += suitCfg.occasionMatch;
  }

  if (constraints.productNoun === "milk" || /\bmilk\b/.test(asked)) {
    const historyText = `${taste.lookingFor ?? ""} ${taste.pastChats.join(" ")} ${taste.lastOrder ?? ""}`.toLowerCase();
    const flavoured = /\b(kool|flavoured|badam|chocolate|rose)\b/.test(text);
    const dessert = /\b(mithai|condensed|tin|mate)\b/.test(text);
    const fresh = /\b(pouch|fresh|taaza|toned|gold|full cream)\b/.test(text);
    const fullCream = /\b(gold|full cream|fullcream)\b/.test(text);
    const tetra = /\btetra\b/.test(text);
    const wantsFull =
      /\b(full cream|gold|thicker)\b/.test(asked) || /\b(full cream|gold)\b/.test(historyText);
    if (dessert) {
      cons.push("Dessert tin, not daily milk");
      suit -= taste.wantsEveryday ? 28 : 10;
    }
    if (flavoured && !/flavou?r/.test(asked)) {
      cons.push("Flavoured, not regular milk");
      suit -= 18;
    }
    if (fresh && !dessert && !flavoured) {
      pros.push("Everyday fresh milk");
      suit += 16;
    }
    if (wantsFull && fullCream) {
      pros.push(/\bfull cream\b/.test(asked) ? "Full cream, as asked" : "Full cream — like last time");
      suit += 22;
    } else if (wantsFull && /\btoned|taaza\b/.test(text) && !fullCream) {
      cons.push("Toned — not full cream");
      suit -= 18;
    }
    if (wantsFull && tetra) {
      cons.push("Tetra pack, not the daily pouch");
      suit -= 10;
    }
  }

  if (constraints.occasion === "interview") {
    if (/\boxford\b/.test(text)) {
      pros.push("Oxford — safest interview look");
      suit += 16;
    }
    if (/\b(faux|synthetic)\b/.test(text)) {
      cons.push("Synthetic, not real leather");
      suit -= 16;
    }
    if (/\bloafer\b/.test(text)) {
      cons.push("More casual than a lace-up oxford");
      suit -= 4;
    }
  }

  if (constraints.audience === "women" && constraints.productNoun === "kurta") {
    if (/\bkurti\b/.test(text)) {
      pros.push("Women’s kurti cut");
      suit += 10;
    }
    if (constraints.maxPrice && product.price <= constraints.maxPrice) {
      suit += 6;
    }
  }

  if (product.cod) suit += suitCfg.codBonus;
  if (taste.lastOrder && text.includes(taste.lastOrder.split(" (")[0].slice(0, 12).toLowerCase())) {
    pros.push("Close to what you bought last");
    suit += suitCfg.lastOrderMatch;
  }

  return { pros: clip(pros), cons: clip(cons), suitScore: suit };
}

export function compareCandidates(
  candidates: Candidate[],
  constraints: ConstraintSet,
  taste: ShopperTaste
): { candidates: Candidate[]; suitPick?: SuitPick } {
  if (candidates.length === 0) return { candidates };

  const pack = candidates.map((candidate) => candidate.product);
  const scored = candidates.map((candidate) => {
    const verdict = verdictFor(candidate.product, constraints, taste, pack);
    const suitWhy =
      verdict.pros[0] ||
      (constraints.priceIntent === "around" && constraints.maxPrice
        ? `Nearest your ${formatINR(constraints.maxPrice)} brief`
        : constraints.maxPrice
          ? `Stays nearest your ${formatINR(constraints.maxPrice)} brief`
          : "Best overall fit for this chat");
    return {
      ...candidate,
      pros: verdict.pros,
      cons: verdict.cons,
      suitScore: verdict.suitScore + Math.round(candidate.score / 8),
      suitWhy,
      suitsYou: false,
    };
  });

  scored.sort((a, b) => {
    if ((b.suitScore ?? 0) !== (a.suitScore ?? 0)) return (b.suitScore ?? 0) - (a.suitScore ?? 0);
    return b.score - a.score;
  });
  scored[0].suitsYou = true;
  if (!scored[0].suitWhy) scored[0].suitWhy = scored[0].pros[0] ?? "Best match for how you’ve been shopping";

  const hero = scored[0];
  return {
    candidates: scored,
    suitPick: {
      productId: hero.product.id,
      name: shortProductTitle(hero.product.name),
      price: hero.product.price,
      why: hero.suitWhy ?? "Best match for this chat",
    },
  };
}

export function suitReply(hero: Candidate, constraints: ConstraintSet, taste: ShopperTaste) {
  const price = formatINR(hero.product.price);
  const why = hero.suitWhy || hero.pros?.[0] || "it matches this chat";
  const asked = `${constraints.searchQuery} ${constraints.productNoun ?? ""}`.toLowerCase();
  const sameLane = (text: string) => {
    const hay = text.toLowerCase();
    if (/\b(shoe|shoes|oxford|footwear|lace)\b/.test(asked)) {
      return /\b(shoe|shoes|oxford|footwear|lace)\b/.test(hay);
    }
    if (/\b(kurti|kurta)\b/.test(asked)) return /\b(kurti|kurta)\b/.test(hay);
    if (/\bmilk\b/.test(asked)) return /\bmilk\b/.test(hay);
    return true;
  };
  const chats = taste.pastChats.filter(sameLane);
  const looking = taste.lookingFor && sameLane(taste.lookingFor) ? taste.lookingFor : "";
  const historyBit =
    chats.length >= 2
      ? ` That fits the through-line from ${chats.slice(0, 3).join(", ").toLowerCase()}.`
      : looking
        ? ` I’ve been watching ${looking} from earlier.`
        : chats[0]
          ? ` That lines up with ${chats[0].toLowerCase()}.`
          : "";
  const other =
    constraints.priceIntent === "around" && constraints.maxPrice
      ? ` You asked around ${formatINR(constraints.maxPrice)}.`
      : constraints.maxPrice
        ? ` Your cap is ${formatINR(constraints.maxPrice)}.`
        : "";
  return `What actually suits you is ${shortProductTitle(hero.product.name)} at ${price} — ${why.toLowerCase()}.${other}${historyBit}`;
}
