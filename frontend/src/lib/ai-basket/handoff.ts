import type { AiBasketLeg, AiThemeId } from "@/lib/ai-basket/themes";
import { BASKET_MAX_LEGS, BASKET_WEIGHT_SUM, normalizeWeightBps } from "@/lib/basket-weights";
import { getAsset } from "@/lib/tokens";

export const AI_BASKET_HANDOFF_KEY = "stockfomo.aiBasket.handoff.v1";
export const AI_BASKET_PUBLISHED_KEY = "stockfomo.aiBasket.published.v1";

export type AiBasketHandoff = {
  v: 1;
  themeId: AiThemeId;
  themeLabel: string;
  symbols: string[];
  weightsBps: Record<string, number>;
  notional: number;
  createdAt: number;
};

export type AiPublishedRecipe = {
  id: string;
  themeId: AiThemeId;
  themeLabel: string;
  address: string;
  legs: Array<{ symbol: string; weightBps: number }>;
  createdAt: number;
  source?: "local" | "chain";
  txHash?: string;
};

export function writeHandoff(payload: AiBasketHandoff): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(AI_BASKET_HANDOFF_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}

export function readHandoff(): AiBasketHandoff | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(AI_BASKET_HANDOFF_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AiBasketHandoff;
    if (parsed?.v !== 1 || !Array.isArray(parsed.symbols)) return null;
    return sanitizeHandoff(parsed);
  } catch {
    return null;
  }
}

/** Read once and clear so trade page won't keep overriding manual edits. */
export function consumeHandoff(): AiBasketHandoff | null {
  const parsed = readHandoff();
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(AI_BASKET_HANDOFF_KEY);
    } catch {
      /* ignore */
    }
  }
  return parsed;
}

export function sanitizeHandoff(input: AiBasketHandoff): AiBasketHandoff | null {
  const symbols = [...new Set(input.symbols.map((s) => s.toUpperCase()))]
    .filter((s) => Boolean(getAsset(s)?.listed))
    .slice(0, BASKET_MAX_LEGS);
  if (symbols.length === 0) return null;
  const raw = symbols.map((s) => (Number(input.weightsBps?.[s]) > 0 ? Number(input.weightsBps[s]) : 1));
  const normalized = normalizeWeightBps(raw);
  const weightsBps = Object.fromEntries(symbols.map((s, i) => [s, normalized[i] ?? 0]));
  const sum = symbols.reduce((a, s) => a + (weightsBps[s] ?? 0), 0);
  if (sum !== BASKET_WEIGHT_SUM) return null;
  return {
    v: 1,
    themeId: input.themeId || "custom",
    themeLabel: input.themeLabel || "Custom theme",
    symbols,
    weightsBps,
    notional: Number(input.notional) > 0 ? Number(input.notional) : 100,
    createdAt: input.createdAt || Date.now(),
  };
}

export function loadPublished(): AiPublishedRecipe[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(AI_BASKET_PUBLISHED_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as AiPublishedRecipe[];
    return Array.isArray(parsed) ? parsed.slice(0, 60) : [];
  } catch {
    return [];
  }
}

export function savePublished(recipe: AiPublishedRecipe): AiPublishedRecipe[] {
  const prev = loadPublished().filter((r) => r.id !== recipe.id);
  const next = [recipe, ...prev].slice(0, 60);
  try {
    localStorage.setItem(AI_BASKET_PUBLISHED_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function findPublished(id: string): AiPublishedRecipe | null {
  return loadPublished().find((r) => r.id === id) ?? null;
}

export function basketSummaryText(legs: AiBasketLeg[], themeLabel: string): string {
  const lines = legs.map((l) => `${l.symbol} ${(l.weightBps / 100).toFixed(2)}%`);
  return [`StockFOMO · ${themeLabel}`, ...lines, `Σ ${legs.reduce((s, l) => s + l.weightBps, 0)} bps`].join("\n");
}

export function agiInstructionText(
  legs: AiBasketLeg[],
  themeLabel: string,
  extras?: { reasonLines?: string[]; impactLines?: string[] },
): string {
  const lines = legs.map((l) => `- ${l.symbol}: ${(l.weightBps / 100).toFixed(2)}%`);
  return [
    "StockFOMO theme basket (rule-based composer, not LLM stock picking; not investment advice).",
    `Theme: ${themeLabel}`,
    "Current basket (official bStocks only):",
    ...lines,
    ...(extras?.reasonLines?.length ? ["Reason summary:", ...extras.reasonLines.map((x) => `- ${x}`)] : []),
    ...(extras?.impactLines?.length ? ["Impact summary:", ...extras.impactLines.map((x) => `- ${x}`)] : []),
    "Please quote / check status only. Do not place any order until I explicitly confirm in Agentic Wallet.",
    "Do not ask for seed phrases, pairing codes, or third-party login QR. Do not bypass wallet confirmation.",
  ].join("\n");
}

export function shortAddress(addr: string): string {
  if (!addr || addr.length < 12) return addr;
  return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
}

/** Compact share payload for URL (?r=). */
export type ShareRecipePayload = {
  v: 1;
  themeId: AiThemeId;
  themeLabel: string;
  legs: Array<{ s: string; w: number }>;
};

export function encodeShareRecipe(input: {
  themeId: AiThemeId;
  themeLabel: string;
  legs: Array<{ symbol: string; weightBps: number }>;
}): string {
  const payload: ShareRecipePayload = {
    v: 1,
    themeId: input.themeId,
    themeLabel: input.themeLabel,
    legs: input.legs.map((l) => ({ s: l.symbol, w: l.weightBps })),
  };
  const json = JSON.stringify(payload);
  const b64 = typeof btoa === "function"
    ? btoa(unescape(encodeURIComponent(json)))
    : Buffer.from(json, "utf8").toString("base64");
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function decodeShareRecipe(raw: string): {
  themeId: AiThemeId;
  themeLabel: string;
  legs: AiBasketLeg[];
} | null {
  try {
    const padded = raw.replace(/-/g, "+").replace(/_/g, "/");
    const pad = padded + "=".repeat((4 - (padded.length % 4)) % 4);
    const json = typeof atob === "function"
      ? decodeURIComponent(escape(atob(pad)))
      : Buffer.from(pad, "base64").toString("utf8");
    const parsed = JSON.parse(json) as ShareRecipePayload;
    if (parsed?.v !== 1 || !Array.isArray(parsed.legs)) return null;
    const symbols = parsed.legs.map((l) => String(l.s).toUpperCase());
    const weights = Object.fromEntries(parsed.legs.map((l) => [String(l.s).toUpperCase(), Number(l.w)]));
    const handoff = sanitizeHandoff({
      v: 1,
      themeId: parsed.themeId || "custom",
      themeLabel: parsed.themeLabel || "Custom theme",
      symbols,
      weightsBps: weights,
      notional: 100,
      createdAt: Date.now(),
    });
    if (!handoff) return null;
    const legs: AiBasketLeg[] = handoff.symbols.map((symbol) => {
      const asset = getAsset(symbol);
      return {
        symbol,
        weightBps: handoff.weightsBps[symbol] ?? 0,
        shallowDepth: Boolean(asset?.shallowDepth),
        name: asset?.name ?? symbol,
      };
    });
    return { themeId: handoff.themeId, themeLabel: handoff.themeLabel, legs };
  } catch {
    return null;
  }
}

export function buildShareUrl(origin: string, encoded: string): string {
  return `${origin.replace(/\/$/, "")}/ai/basket?r=${encoded}`;
}
