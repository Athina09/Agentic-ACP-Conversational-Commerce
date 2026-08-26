export function friendlyError(message: string): string {
  const text = message.trim();
  if (/failed to fetch|networkerror|load failed|network request failed/i.test(text)) {
    return "Couldn't reach the shop. Try again.";
  }
  return text;
}
