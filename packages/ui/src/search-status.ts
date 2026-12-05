// The current status event identifies the tool through its localized display text.
export function isWebSearch(phase: string, text: string) {
  return phase === "working" && (text === "Searching the web" || text === "أبحث في الويب");
}
