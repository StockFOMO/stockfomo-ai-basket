import { BASKET_MAX_LEGS, equalWeightMap, normalizeWeightBps } from "@/lib/basket-weights";
import { TRADABLE_ASSETS, getAsset, type TradableAsset } from "@/lib/tokens";

export type AiThemeId = "ai_chips" | "mag7" | "broad_etf" | "china_tech" | "liquid" | "custom";

export type AiThemeChip = {
  id: Exclude<AiThemeId, "custom">;
  /** zh-CN source key for tt() */
  labelKey: string;
};

export type AiBasketLeg = {
  symbol: string;
  weightBps: number;
  shallowDepth: boolean;
  name: string;
};

export const AI_THEME_CHIPS: AiThemeChip[] = [
  { id: "ai_chips", labelKey: "AI 芯片" },
  { id: "mag7", labelKey: "Magnificent 7" },
  { id: "broad_etf", labelKey: "宽基 ETF" },
  { id: "china_tech", labelKey: "中概" },
  { id: "liquid", labelKey: "高流动性" },
];

const THEME_CANDIDATES: Record<Exclude<AiThemeId, "custom">, string[]> = {
  ai_chips: ["NVDAB", "TSMB", "SOXLB", "INTCB", "MSFTB", "GOOGLB", "QQQB"],
  mag7: ["AAPLB", "MSFTB", "GOOGLB", "AMZNB", "METAB", "TSLAB", "NVDAB"],
  broad_etf: ["QQQB", "SPYB", "EWJB", "EWTB", "EWYB"],
  china_tech: ["BABAB", "PDDB", "ANTB"],
  liquid: [], // filled from assets
};

function officialListed(): TradableAsset[] {
  return TRADABLE_ASSETS.filter((a) => a.listed && a.issuer === "bStocks");
}

function pickOfficial(symbols: string[], opts?: { allowLeverage?: boolean }): TradableAsset[] {
  const allowLev = opts?.allowLeverage ?? false;
  const out: TradableAsset[] = [];
  const seen = new Set<string>();
  for (const raw of symbols) {
    const symbol = raw.toUpperCase();
    if (seen.has(symbol)) continue;
    const asset = getAsset(symbol);
    if (!asset || !asset.listed || asset.issuer !== "bStocks") continue;
    if (asset.leverage && !allowLev) continue;
    seen.add(symbol);
    out.push(asset);
    if (out.length >= BASKET_MAX_LEGS) break;
  }
  return out;
}

function legsFromAssets(assets: TradableAsset[]): AiBasketLeg[] {
  const sliced = assets.slice(0, BASKET_MAX_LEGS);
  const weights = equalWeightMap(sliced.map((a) => a.symbol));
  return sliced.map((a) => ({
    symbol: a.symbol,
    weightBps: weights[a.symbol] ?? 0,
    shallowDepth: Boolean(a.shallowDepth),
    name: a.name,
  }));
}

export function buildThemeBasket(themeId: Exclude<AiThemeId, "custom">): AiBasketLeg[] {
  if (themeId === "liquid") {
    const preferred = officialListed().filter((a) => !a.leverage && !a.shallowDepth);
    const fallback = officialListed().filter((a) => !a.leverage);
    const pool = (preferred.length >= 3 ? preferred : fallback).slice(0, 6);
    return legsFromAssets(pool);
  }
  return legsFromAssets(pickOfficial(THEME_CANDIDATES[themeId]));
}

/** Map free text to a theme or explicit symbols. */
export function buildCustomBasket(text: string): { themeId: AiThemeId; labelKey: string; legs: AiBasketLeg[]; hintKey?: string } {
  const raw = text.trim();
  const lower = raw.toLowerCase();
  if (!raw) {
    return { themeId: "custom", labelKey: "自定义主题", legs: [], hintKey: "请先选择主题或输入关键词。" };
  }

  if (/ai\s*芯片|半导体|semi|chip|nvidia|nvda|ai\b/.test(lower) || /芯片/.test(raw)) {
    return { themeId: "ai_chips", labelKey: "AI 芯片", legs: buildThemeBasket("ai_chips") };
  }
  if (/mag(?:nificent)?\s*7|七巨头|美股七/.test(lower) || /mag7/.test(lower)) {
    return { themeId: "mag7", labelKey: "Magnificent 7", legs: buildThemeBasket("mag7") };
  }
  if (/宽基|etf|指数|spy|qqq/.test(lower)) {
    return { themeId: "broad_etf", labelKey: "宽基 ETF", legs: buildThemeBasket("broad_etf") };
  }
  if (/中概|baba|阿里|拼多多|蚂蚁/.test(lower) || /china/.test(lower)) {
    return { themeId: "china_tech", labelKey: "中概", legs: buildThemeBasket("china_tech") };
  }
  if (/高流动|流动性|liquid/.test(lower)) {
    return { themeId: "liquid", labelKey: "高流动性", legs: buildThemeBasket("liquid") };
  }

  const mentioned: string[] = [];
  for (const asset of officialListed()) {
    const sym = asset.symbol.toUpperCase();
    const re = new RegExp(`\\b${sym.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
    if (re.test(raw) || lower.includes(sym.toLowerCase())) mentioned.push(sym);
  }
  // also bare tickers without B suffix if unique map
  const bareMap: Record<string, string> = {
    NVDA: "NVDAB",
    TSLA: "TSLAB",
    AAPL: "AAPLB",
    MSFT: "MSFTB",
    GOOGL: "GOOGLB",
    GOOG: "GOOGLB",
    AMZN: "AMZNB",
    META: "METAB",
    QQQ: "QQQB",
    SPY: "SPYB",
    TSM: "TSMB",
    INTC: "INTCB",
    NFLX: "NFLXB",
    BABA: "BABAB",
    PDD: "PDDB",
  };
  for (const [bare, sym] of Object.entries(bareMap)) {
    const re = new RegExp(`\\b${bare}\\b`, "i");
    if (re.test(raw) && !mentioned.includes(sym)) mentioned.push(sym);
  }

  const assets = pickOfficial(mentioned, { allowLeverage: true });
  if (assets.length === 0) {
    return {
      themeId: "custom",
      labelKey: "自定义主题",
      legs: [],
      hintKey: "未匹配到官方标的，请换主题芯片或写入 NVDAB 等代号。",
    };
  }
  return { themeId: "custom", labelKey: "自定义主题", legs: legsFromAssets(assets) };
}

export function officialSymbolOptions(): Array<{ symbol: string; name: string; shallowDepth: boolean; leverage: boolean }> {
  return officialListed().map((a) => ({
    symbol: a.symbol,
    name: a.name,
    shallowDepth: Boolean(a.shallowDepth),
    leverage: Boolean(a.leverage),
  }));
}

export function rebalanceLegs(symbols: string[], weights: Record<string, number>): AiBasketLeg[] {
  const unique = [...new Set(symbols.map((s) => s.toUpperCase()))].slice(0, BASKET_MAX_LEGS);
  const assets = unique
    .map((symbol) => getAsset(symbol))
    .filter((a): a is TradableAsset => Boolean(a && a.listed));
  const ordered = assets.map((a) => a.symbol);
  const bpsList = normalizeWeightBps(ordered.map((s) => weights[s] ?? 1));
  return assets.map((a, i) => ({
    symbol: a.symbol,
    weightBps: bpsList[i] ?? 0,
    shallowDepth: Boolean(a.shallowDepth),
    name: a.name,
  }));
}

export function legsWeightSum(legs: AiBasketLeg[]): number {
  return legs.reduce((s, l) => s + l.weightBps, 0);
}


/** Rule-based explanation keys for tt(). Never invent returns or market forecasts. */
export type BasketExplanation = {
  /** Primary why-these-assets line (zh source key) */
  thesisKey: string;
  /** Weighting rule */
  weightKey: string;
  /** Optional risk notes */
  riskKeys: string[];
  /** Args for riskKeys placeholders */
  riskArgs: string[][];
  /** Plain symbol list for AGI text */
  symbolsLine: string;
};

const THEME_THESIS: Record<Exclude<AiThemeId, "custom">, string> = {
  ai_chips: "规则选入官方半导体 / AI 相关 bStocks（非预测收益）。",
  mag7: "规则选入官方 Magnificent 7 对应 bStocks（等权起点）。",
  broad_etf: "规则选入官方宽基 / 地区 ETF 类 bStocks。",
  china_tech: "规则选入官方中概相关 bStocks。",
  liquid: "规则优先非杠杆、非浅池的官方标的作为高流动性起点。",
};

export function maxWeightBps(legs: AiBasketLeg[]): number {
  return legs.reduce((m, l) => Math.max(m, l.weightBps), 0);
}

export function topTwoWeightBps(legs: AiBasketLeg[]): number {
  const sorted = [...legs].map((l) => l.weightBps).sort((a, b) => b - a);
  return (sorted[0] ?? 0) + (sorted[1] ?? 0);
}

export function explainBasket(args: {
  themeId: AiThemeId;
  legs: AiBasketLeg[];
  source?: "theme" | "custom" | "fork" | "share";
}): BasketExplanation {
  const { themeId, legs, source } = args;
  const thesisKey =
    themeId === "custom"
      ? source === "fork"
        ? "已载入链上配方为草稿，可改权重后由你的 Agent ID 发布。"
        : source === "share"
          ? "已从分享链接载入配方，权重可改；发布需官方 Agent ID。"
          : "按你输入匹配到的官方代号组成篮子（仅官方 27 只内）。"
      : THEME_THESIS[themeId];

  const equal =
    legs.length > 0 &&
    legs.every((l) => Math.abs(l.weightBps - legs[0].weightBps) <= 1);
  const weightKey = equal
    ? "权重逻辑：等权分配（合计 100%），可手动调整。"
    : "权重逻辑：自定义比例（须合计 100%）。";

  const riskKeys: string[] = [];
  const riskArgs: string[][] = [];
  const shallow = legs.filter((l) => l.shallowDepth).map((l) => l.symbol);
  if (shallow.length) {
    riskKeys.push("浅池提示：{0} 深度可能偏薄，冲击预检时请留意。");
    riskArgs.push([shallow.join(" / ")]);
  }
  const maxBps = maxWeightBps(legs);
  if (maxBps >= 4000) {
    riskKeys.push("集中度偏高：单腿权重 ≥ 40%，分散度较低。");
    riskArgs.push([]);
  } else if (topTwoWeightBps(legs) >= 7000 && legs.length >= 2) {
    riskKeys.push("集中度提示：前两腿合计 ≥ 70%。");
    riskArgs.push([]);
  }
  if (legs.length <= 2 && legs.length > 0) {
    riskKeys.push("腿数偏少：组合更集中，可按需加入更多官方标的。");
    riskArgs.push([]);
  }
  if (!riskKeys.length && legs.length) {
    riskKeys.push("未发现额外规则风险标记；仍须自行做冲击预检与交易确认。");
    riskArgs.push([]);
  }

  return {
    thesisKey,
    weightKey,
    riskKeys,
    riskArgs,
    symbolsLine: legs.map((l) => `${l.symbol} ${(l.weightBps / 100).toFixed(2)}%`).join(", "),
  };
}

export function quoteDeskSummary(args: {
  legs: AiBasketLeg[];
  quoteAccepted: boolean | null;
  rejectReasons: string[];
  maxImpactBps: number | null;
}): {
  concentrationKey: string;
  shallowKey: string | null;
  shallowArgs: string[];
  impactKey: string;
  impactArgs: string[];
  verdictKey: string;
  verdictArgs: string[];
} {
  const maxBps = maxWeightBps(args.legs);
  const concentrationKey =
    maxBps >= 4000
      ? "集中度：偏高（单腿 ≥ 40%）。"
      : topTwoWeightBps(args.legs) >= 7000
        ? "集中度：中等偏高（前两腿 ≥ 70%）。"
        : "集中度：相对分散。";
  const shallow = args.legs.filter((l) => l.shallowDepth).map((l) => l.symbol);
  const shallowKey = shallow.length ? "浅池腿：{0} — 大额名义金额时冲击可能更大。" : null;
  const shallowArgs = shallow.length ? [shallow.join(" / ")] : [];
  let impactKey = "冲击：尚未询价。";
  let impactArgs: string[] = [];
  if (args.maxImpactBps != null) {
    const pct = (args.maxImpactBps / 100).toFixed(2);
    impactArgs = [pct];
    if (args.maxImpactBps >= 200) impactKey = "冲击：最大单腿约 {0}%，偏高，请降低名义或调整权重。";
    else if (args.maxImpactBps >= 80) impactKey = "冲击：最大单腿约 {0}%，中等，请结合交易页确认。";
    else impactKey = "冲击：最大单腿约 {0}%，相对温和（仍非成交保证）。";
  }
  let verdictKey = "整单：对齐权重并询价后可见结论。";
  let verdictArgs: string[] = [];
  if (args.quoteAccepted === true) verdictKey = "整单：预检可通过（仍须在交易页确认，网页不会代下单）。";
  if (args.quoteAccepted === false) {
    if (args.rejectReasons.length) {
      verdictKey = "整单：预检未通过 — {0}";
      verdictArgs = [args.rejectReasons[0]];
    } else {
      verdictKey = "整单：预检未通过，请调整篮子或名义金额。";
    }
  }
  return { concentrationKey, shallowKey, shallowArgs, impactKey, impactArgs, verdictKey, verdictArgs };
}


export type ThemeProfile = {
  id: Exclude<AiThemeId, "custom">;
  labelKey: string;
  /** One-line blurb for cards */
  blurbKey: string;
  /** Longer composition explanation */
  compositionKey: string;
  /** Default weight rule */
  weightRuleKey: string;
  symbols: string[];
};

const THEME_BLURB: Record<Exclude<AiThemeId, "custom">, { blurbKey: string; compositionKey: string; weightRuleKey: string }> = {
  ai_chips: {
    blurbKey: "半导体与 AI 相关官方 bStocks 主题篮（规则选股，非预测）。",
    compositionKey: "成分侧重官方列表中的半导体 / AI 相关标的（如 NVDAB、TSMB、SOXLB、INTCB 等，以实际可用官方池为准）。归入本主题是因为其主业或指数敞口与算力、芯片供应链相关；默认等权作为可编辑起点。",
    weightRuleKey: "默认等权分配至 100%，可在创作页手动调整。",
  },
  mag7: {
    blurbKey: "Magnificent 7 对应官方 bStocks 主题篮。",
    compositionKey: "成分映射官方 Magnificent 7 相关 bStocks（如 AAPLB、MSFTB、GOOGLB、AMZNB、METAB、TSLAB、NVDAB，以实际上架为准）。归入本主题是为了提供一组常见大型科技敞口的规则起点；默认等权。",
    weightRuleKey: "默认等权分配至 100%，可在创作页手动调整。",
  },
  broad_etf: {
    blurbKey: "宽基 / 地区 ETF 类官方 bStocks 主题篮。",
    compositionKey: "成分选自官方宽基或地区 ETF 类 bStocks（如 QQQB、SPYB、EWJB、EWTB、EWYB）。归入本主题是为了用规则表达分散指数敞口，而非个股押注；默认等权。",
    weightRuleKey: "默认等权分配至 100%，可在创作页手动调整。",
  },
  china_tech: {
    blurbKey: "中概相关官方 bStocks 主题篮。",
    compositionKey: "成分选自官方中概相关 bStocks（如 BABAB、PDDB、ANTB）。归入本主题是因为发行人业务与中概科技/平台经济相关；默认等权。",
    weightRuleKey: "默认等权分配至 100%，可在创作页手动调整。",
  },
  liquid: {
    blurbKey: "优先非杠杆、非浅池官方标的的高流动性起点篮。",
    compositionKey: "成分由规则从官方 27 只中筛选：优先非杠杆且非浅池标的；若不足则放宽至非杠杆。归入本主题是为降低深度约束下的起步摩擦，不是收益排序；默认等权。",
    weightRuleKey: "默认等权分配至 100%，可在创作页手动调整。",
  },
};

export function themeCandidateSymbols(themeId: Exclude<AiThemeId, "custom">): string[] {
  if (themeId === "liquid") {
    return buildThemeBasket("liquid").map((l) => l.symbol);
  }
  return pickOfficial(THEME_CANDIDATES[themeId]).map((a) => a.symbol);
}

export function getThemeProfile(themeId: Exclude<AiThemeId, "custom">): ThemeProfile {
  const chip = AI_THEME_CHIPS.find((c) => c.id === themeId)!;
  const meta = THEME_BLURB[themeId];
  return {
    id: themeId,
    labelKey: chip.labelKey,
    blurbKey: meta.blurbKey,
    compositionKey: meta.compositionKey,
    weightRuleKey: meta.weightRuleKey,
    symbols: themeCandidateSymbols(themeId),
  };
}

export function allThemeProfiles(): ThemeProfile[] {
  return AI_THEME_CHIPS.map((c) => getThemeProfile(c.id));
}

/** Weighted 24h change: only legs with a real change count; missing prices are skipped (never treat as 0). */
export function weightedChange24h(
  legs: Array<{ symbol: string; weightBps: number }>,
  changeBySymbol: Map<string, number | null | undefined>,
): number | null {
  let w = 0;
  let acc = 0;
  for (const leg of legs) {
    const ch = changeBySymbol.get(leg.symbol.toUpperCase());
    if (ch == null || !Number.isFinite(ch)) continue;
    acc += ch * (leg.weightBps / 10_000);
    w += leg.weightBps;
  }
  if (w <= 0) return null;
  // rescale to included weight so missing legs don't dilute toward 0
  return acc / (w / 10_000);
}

export function notionalSplits(
  legs: Array<{ symbol: string; weightBps: number }>,
  notionalUsd: number,
): Array<{ symbol: string; weightBps: number; amountUsd: number }> {
  const n = Number.isFinite(notionalUsd) && notionalUsd > 0 ? notionalUsd : 0;
  return legs.map((l) => ({
    symbol: l.symbol,
    weightBps: l.weightBps,
    amountUsd: (n * l.weightBps) / 10_000,
  }));
}

