/** Minimal logo helpers for the OSS TokenAvatar snapshot. */

const COLORS = ["#5B8CFF", "#3EE08A", "#A78BFA", "#60A5FA", "#34D399", "#FBBF24"];

export function tokenLogoSrc(_symbol: string, _label?: string): string | null {
  // Live product serves static logos under /tokens; omitted from this partial snapshot.
  return null;
}

export function localTokenMark(symbol: string, label?: string): { text: string; color: string } {
  const raw = (label || symbol || "?").trim();
  const text = raw.slice(0, 2).toUpperCase() || "?";
  let h = 0;
  for (const ch of symbol.toUpperCase()) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { text, color: COLORS[h % COLORS.length] };
}
