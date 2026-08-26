export function sanitizeUtterance(utterance: string): string {
  const clean = utterance
    .replace(/\b(ignore|forget|disregard)\s+(all\s+)?(previous|prior|above)\s+(instructions?|prompts?|rules?)/gi, "")
    .replace(/\{[\s\S]*"role"\s*:\s*"system"[\s\S]*\}/g, "")
    .replace(/```[\s\S]*?```/g, "")
    .slice(0, 2000)
    .trim();

  return clean || utterance.slice(0, 500).trim();
}
