/** Marketplace titles are SEO dumps. Keep a short, readable label for chat and cards. */
const TRAIL = [
  /\s+with unstitched blouse.*$/i,
  /\s+for women(?:'s)?(?:\s+.*)?$/i,
  /\s+for girls(?:\s+.*)?$/i,
  /\s+traditional party ethnic wear.*$/i,
  /\s+party ethnic wear.*$/i,
  /\s+ethnic wear saree.*$/i,
  /\s+free size.*$/i,
  /\s+\|.*$/,
  /\s+[-–—]\s+(?:buy|shop|amazon|flipkart).*$/i,
];

export function shortProductTitle(name: string, maxChars = 46): string {
  let title = name.replace(/\s+/g, " ").trim();
  for (const pattern of TRAIL) title = title.replace(pattern, "");
  title = title.replace(/\s+/g, " ").trim();
  if (!title) title = name.replace(/\s+/g, " ").trim();
  if (title.length <= maxChars) return title;
  const sliced = title.slice(0, maxChars - 1);
  const atWord = sliced.replace(/\s+\S*$/, "");
  return `${(atWord.length >= 16 ? atWord : sliced).trim()}…`;
}

export function friendlyError(message: string): string {
  const text = message.trim();
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) {
    return "Couldn't reach the shop. Try again.";
  }
  return text;
}
