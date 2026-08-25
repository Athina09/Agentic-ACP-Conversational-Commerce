export function wantsFirstItem(utterance: string) {
  return /^(i('?ll)? take the first|the first one|add (the )?first|checkout the first|buy the first)\b/i.test(
    utterance.trim()
  );
}

export function wantsSuitPick(utterance: string) {
  return /\b(suits me|the one that suits|your pick|what suits me)\b/i.test(utterance.trim());
}

export function wantsCompare(utterance: string) {
  const text = utterance.trim();
  return /^(compare( these)?|pros and cons|show (the )?pros)\b/i.test(text) || /\bcompare (these|them|picks|it)\b/i.test(text);
}

export function wantsPayNow(utterance: string) {
  const text = utterance.trim().toLowerCase();
  if (/^(buy|purchase|pay|checkout|order)\b/.test(text)) return true;
  if (/\b(buy it|buy this|buy that|pay now|place order|add to (cart|bag)|checkout)\b/.test(text)) {
    return true;
  }
  if (/\b(gonna|going to|wanna|want to)\s+(buy|purchase|order|checkout|pay)\b/.test(text)) return true;
  return false;
}

export function wantsSameAsLastTime(utterance: string) {
  return /^same as last time\b/i.test(utterance.trim());
}

export function wantsToStop(utterance: string) {
  return /^(that'?s all|no thanks|i'?m done|done)\b/i.test(utterance.trim());
}
