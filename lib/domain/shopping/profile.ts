import { extractBrand } from "@/lib/domain/shopping/search-query";
import {
  inferLanguageHint,
  parseColors,
  parseExcludedBrands,
  parseSizes,
  parseStyles,
} from "@/lib/domain/shopping/intent-extras";
import type { ConstraintSet } from "@/lib/domain/shopping/intent";
import { parseBudget } from "@/lib/domain/shopping/intent";
import type { ShopPick, ShopProfile, ShopperPreferences, ShopPurchase } from "@/lib/domain/chat/store";

export type { ShopPurchase, ShopperPreferences } from "@/lib/domain/chat/store";
export { parseStyles } from "@/lib/domain/shopping/intent-extras";

function unique(values: string[]) {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    const next = value.trim().toLowerCase();
    if (!next || seen.has(next)) continue;
    seen.add(next);
    out.push(next);
  }
  return out;
}

export function emptyPreferences(): ShopperPreferences {
  return { brands: [], sizes: [], colors: [], styles: [], dislikes: [] };
}

export function mergePreferences(
  base: ShopperPreferences | undefined,
  extra: Partial<ShopperPreferences>
): ShopperPreferences {
  const current = base ?? emptyPreferences();
  const budgets = [extra.typicalBudget, current.typicalBudget].filter(
    (value): value is number => typeof value === "number" && value > 0
  );
  return {
    brands: unique([...(extra.brands ?? []), ...current.brands]).slice(0, 12),
    sizes: unique([...(extra.sizes ?? []), ...current.sizes]).slice(0, 8),
    colors: unique([...(extra.colors ?? []), ...current.colors]).slice(0, 8),
    styles: unique([...(extra.styles ?? []), ...current.styles]).slice(0, 10),
    dislikes: unique([...(extra.dislikes ?? []), ...current.dislikes]).slice(0, 12),
    typicalBudget:
      budgets.length === 0
        ? current.typicalBudget
        : Math.round(budgets.reduce((sum, value) => sum + value, 0) / budgets.length),
    language: extra.language || current.language,
  };
}

export function preferencesFromUtterance(utterance: string): Partial<ShopperPreferences> {
  const brand = extractBrand(utterance);
  const budget = parseBudget(utterance)?.maxPrice;
  return {
    brands: brand ? [brand] : [],
    sizes: parseSizes(utterance),
    colors: parseColors(utterance),
    styles: parseStyles(utterance),
    dislikes: parseExcludedBrands(utterance),
    typicalBudget: budget,
    language: inferLanguageHint(utterance),
  };
}

export function preferencesFromConstraints(constraints?: ConstraintSet): Partial<ShopperPreferences> {
  if (!constraints) return {};
  return {
    brands: constraints.brand ? [constraints.brand] : constraints.brands ?? [],
    sizes: constraints.sizes ?? [],
    colors: constraints.colors ?? [],
    styles: constraints.styles ?? [],
    dislikes: constraints.excludedBrands ?? [],
    typicalBudget: constraints.maxPrice,
    language: constraints.language,
  };
}

export function rememberTurn(
  profile: ShopProfile,
  input: { utterance?: string; constraints?: ConstraintSet; picks?: ShopPick[] }
): ShopProfile {
  const fromTalk = input.utterance ? preferencesFromUtterance(input.utterance) : {};
  const fromIntent = preferencesFromConstraints(input.constraints);
  const pickBrands = (input.picks ?? [])
    .map((pick) => extractBrand(pick.name) ?? "")
    .filter(Boolean);
  const pickPrices = (input.picks ?? []).map((pick) => pick.price).filter((price) => price > 0);
  const medianPick =
    pickPrices.length > 0
      ? [...pickPrices].sort((a, b) => a - b)[Math.floor(pickPrices.length / 2)]
      : undefined;
  return {
    ...profile,
    preferences: mergePreferences(profile.preferences, {
      ...fromTalk,
      ...fromIntent,
      brands: [...(fromIntent.brands ?? []), ...(fromTalk.brands ?? []), ...pickBrands],
      typicalBudget: fromIntent.typicalBudget ?? fromTalk.typicalBudget ?? medianPick,
    }),
  };
}

export function rememberPurchase(
  profile: ShopProfile,
  purchase: ShopPurchase
): ShopProfile {
  const purchases = [purchase, ...(profile.purchases ?? [])]
    .filter((row, index, list) => list.findIndex((item) => item.id === row.id && item.at === row.at) === index)
    .slice(0, 20);
  return {
    ...profile,
    lastOrder: `${purchase.name} (₹${purchase.price})`,
    lastPicks: [
      { id: purchase.id, name: purchase.name, price: purchase.price },
      ...profile.lastPicks.filter((pick) => pick.id !== purchase.id),
    ].slice(0, 8),
    purchases,
    preferences: mergePreferences(profile.preferences, {
      brands: purchase.brand ? [purchase.brand] : [],
      typicalBudget: purchase.price,
    }),
  };
}

export function applyProfileToConstraints(
  constraints: ConstraintSet,
  preferences?: ShopperPreferences
): ConstraintSet {
  if (!preferences) return constraints;
  const requestedBrands = unique([
    ...(constraints.brand ? [constraints.brand] : []),
    ...(constraints.brands ?? []),
  ]);
  const dislikes = preferences.dislikes.filter((brand) => !requestedBrands.includes(brand.toLowerCase()));
  const excluded = unique([...(constraints.excludedBrands ?? []), ...dislikes]).filter(
    (brand) => !requestedBrands.includes(brand.toLowerCase())
  );
  const brands = unique([...(constraints.brands ?? []), ...preferences.brands]);
  const colors = constraints.colors?.length ? constraints.colors : preferences.colors;
  const sizes = constraints.sizes?.length ? constraints.sizes : preferences.sizes;
  const styles = constraints.styles?.length ? constraints.styles : preferences.styles;
  return {
    ...constraints,
    excludedBrands: excluded.length ? excluded : undefined,
    brands: brands.length ? brands : constraints.brands,
    colors: colors.length ? colors : constraints.colors,
    sizes: sizes.length ? sizes : constraints.sizes,
    styles: styles.length ? styles : constraints.styles,
    language: constraints.language || preferences.language,
  };
}

export function profileSummary(preferences?: ShopperPreferences): string[] {
  if (!preferences) return [];
  const facts: string[] = [];
  if (preferences.brands.length) facts.push(`Likes ${preferences.brands.slice(0, 4).join(", ")}`);
  if (preferences.colors.length) facts.push(`Colours: ${preferences.colors.join(", ")}`);
  if (preferences.sizes.length) facts.push(`Sizes: ${preferences.sizes.join(", ")}`);
  if (preferences.styles.length) facts.push(`Style: ${preferences.styles.slice(0, 4).join(", ")}`);
  if (preferences.typicalBudget) facts.push(`Usual budget around ₹${preferences.typicalBudget}`);
  if (preferences.dislikes.length) facts.push(`Skip ${preferences.dislikes.join(", ")}`);
  if (preferences.language) facts.push(`Talks in ${preferences.language}`);
  return facts;
}
