export const INTENT_FIT = {
  nounMatch: 40,
  ethnicMismatch: -24,
  spokenEthnicBonus: 18,
  nameTokenHit: 10,
  aliasTokenHit: 8,
  descriptionTokenHit: 3,
  brandMatch: 28,
  genderMatch: 10,
  categoryMatch: 8,
  occasionMatch: 22,
  formalMatch: 16,
  interviewOxford: 18,
  interviewDerby: 8,
  interviewLoafer: 2,
  interviewPatent: -4,
  interviewFaux: -16,
  interviewLeather: 8,
  forbiddenPenalty: -50,
  highReviews: 6,
  mediumReviews: 3,
  maxDiscountBonus: 8,
} as const;

export const CANDIDATE_SCORE = {
  base: 10,
  quickCommerceBonus: 16,
  preferredMerchantMatch: 28,
  preferredMerchantMiss: -18,
  deliveryOnTime: 24,
  deliveryLate: -16,
  deliveryFast: 22,
  deliverySlow: -12,
  hasEta: 6,
} as const;

export const SUIT_VERDICT = {
  initialScore: 40,
  nearBudget: 24,
  tooCheap: -22,
  overBudget: -16,
  fitsCap: 18,
  overCap: -22,
  lowestPriceValue: 16,
  lowestPriceNormal: 8,
  costlierValue: -12,
  costlierNormal: -4,
  typicalBudgetFit: 10,
  typicalBudgetOver: -10,
  fastestSpeed: 16,
  fastestNormal: 8,
  slowerSpeed: -10,
  slowerNormal: -3,
  etaBonus: 4,
  topRated: 8,
  weakReviews: -6,
  discountBonus: 6,
  brandMatch: 14,
  occasionMatch: 12,
  codBonus: 2,
  lastOrderMatch: 8,
} as const;

export type ScoringConfig = {
  intentFit: typeof INTENT_FIT;
  candidateScore: typeof CANDIDATE_SCORE;
  suitVerdict: typeof SUIT_VERDICT;
};

export function getScoringConfig(): ScoringConfig {
  return {
    intentFit: INTENT_FIT,
    candidateScore: CANDIDATE_SCORE,
    suitVerdict: SUIT_VERDICT,
  };
}
