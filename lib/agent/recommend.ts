import type { Candidate } from "@/lib/agent/candidates";
import type { ConstraintSet } from "@/lib/agent/intent-parser";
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

export function recommendFollowUps(
  constraints: ConstraintSet,
  candidates: Candidate[]
): string[] {
  if (candidates.length === 0) {
    return ["Show me something nearby", "Raise the budget a bit", "Try a different style"];
  }
  if (constraints.productNoun === "milk") {
    return ["Full cream instead", "Need it in 10 mins", "I'll take the first one"];
  }
  if (constraints.productNoun === "kurta") {
    return ["Something cheaper", "Festive print", "I'll take the first one"];
  }
  if (constraints.occasion === "interview") {
    return ["Something cheaper", "Black pair", "I'll take the first one"];
  }
  return ["Something cheaper", "Need it tomorrow", "I'll take the first one"];
}

export function recommendReply(constraints: ConstraintSet, candidates: Candidate[]): string {
  const label = itemLabel(constraints);
  if (candidates.length === 0) {
    if (/\b(cheaper|sasta|lower)\b/i.test(constraints.rawUtterance)) {
      return `I don’t have a cheaper ${label} in this shop right now. I can raise the budget a bit or switch the style.`;
    }
    return `I couldn’t find ${label} just now. Tell me a nearby style or budget and I’ll shop again.`;
  }

  const pick = candidates[0].product;
  const price = formatINR(pick.price);
  const store = pick.merchant || pick.ships_from;
  const eta = pick.eta ? ` Get it in ${pick.eta}.` : "";
  const overBudget =
    constraints.maxPrice && pick.price > constraints.maxPrice
      ? ` A couple sit a little over ${formatINR(constraints.maxPrice)}, so I’m flagging those.`
      : "";

  if (constraints.brand && constraints.productNoun === "milk") {
    const brand = constraints.brand[0].toUpperCase() + constraints.brand.slice(1);
    return `I’d recommend these ${brand} milks from ${store}. Start with ${pick.name} at ${price} — it’s the everyday pick.${eta}`;
  }

  if (constraints.productNoun === "kurta" && constraints.audience === "women") {
    const budget = constraints.maxPrice ? ` under ${formatINR(constraints.maxPrice)}` : "";
    return `Here are women’s kurtis I’d actually pick${budget}. ${pick.name} at ${price} is the one I’d start with${store ? ` from ${store}` : ""}.${eta}${overBudget}`;
  }

  if (constraints.productNoun === "kurta" && constraints.occasion === "festive") {
    return `For Diwali I’d start with ${pick.name} at ${price} — cotton, festive, and within budget.${eta}${overBudget}`;
  }

  if (constraints.productNoun === "shoes" && constraints.occasion === "interview") {
    return `For an interview, I’d go with these formals. ${pick.name} at ${price} is a safe first pick.${eta}`;
  }

  return `I’d start with ${pick.name} at ${price} for ${label}.${eta}${overBudget}`;
}
