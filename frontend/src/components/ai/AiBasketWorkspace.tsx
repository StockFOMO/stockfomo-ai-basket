/**
 * AI Basket workspace (source snapshot from the live product).
 * Requires wallet providers (wagmi / RainbowKit) and product CSS utilities in a full app.
 * This open-source tree is for inspection and rebuild — not a standalone deployable monorepo.
 */
"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { AllocationRing, allocationColor } from "@/components/ai/AllocationRing";
import { useI18n } from "@/components/i18n/I18nProvider";
import { TokenAvatar } from "@/components/trade/TokenAvatar";
import { useAiBasketAgentId } from "@/hooks/useAiBasketAgentId";
import { useAiBasketPrices } from "@/hooks/useAiBasketPrices";
import { useThemeBasketRegistry } from "@/hooks/useThemeBasketRegistry";
import {
  agiInstructionText,
  basketSummaryText,
  buildShareUrl,
  decodeShareRecipe,
  encodeShareRecipe,
  findPublished,
  loadPublished,
  savePublished,
  shortAddress,
  writeHandoff,
  type AiPublishedRecipe,
} from "@/lib/ai-basket/handoff";
import {
  THEME_BASKET_REGISTRY_ADDRESS,
  THEME_BASKET_REGISTRY_READY,
} from "@/lib/ai-basket/registry";
import {
  AI_THEME_CHIPS,
  allThemeProfiles,
  buildCustomBasket,
  buildThemeBasket,
  explainBasket,
  getThemeProfile,
  legsWeightSum,
  notionalSplits,
  officialSymbolOptions,
  quoteDeskSummary,
  rebalanceLegs,
  weightedChange24h,
  type AiBasketLeg,
  type AiThemeId,
  type BasketExplanation,
} from "@/lib/ai-basket/themes";
import { BASKET_MAX_LEGS, setLockedWeightBps } from "@/lib/basket-weights";
import { fetchBasketQuote } from "@/lib/fetch-basket-quote";
import { clsx, formatNumber, formatPct } from "@/lib/format";
import type { BasketQuoteResult } from "@/lib/slippage";

const SOURCIFY_URL =
  "https://repo.sourcify.dev/contracts/full_match/56/0x23Fd34DCa386e19E9266C33Bc083D80d46a57070/";

type Mode = "browse" | "create";
type ForkMeta = { kind: "chain" | "local" | "share"; id: string; publisher?: string } | null;

export function AiBasketWorkspace() {
  const { tt } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { openConnectModal } = useConnectModal();
  const registry = useThemeBasketRegistry();
  const prices = useAiBasketPrices();

  const [mode, setMode] = useState<Mode>("browse");
  const [themeId, setThemeId] = useState<AiThemeId | null>(null);
  const [themeLabel, setThemeLabel] = useState("");
  const [customText, setCustomText] = useState("");
  const [legs, setLegs] = useState<AiBasketLeg[]>([]);
  const [explanation, setExplanation] = useState<BasketExplanation | null>(null);
  const [forkedFrom, setForkedFrom] = useState<ForkMeta>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [notional, setNotional] = useState("100");
  const [quoting, setQuoting] = useState(false);
  const [quote, setQuote] = useState<BasketQuoteResult | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [agentInput, setAgentInput] = useState("");
  const [published, setPublished] = useState<AiPublishedRecipe[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [addSymbol, setAddSymbol] = useState("");
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [bootstrapped, setBootstrapped] = useState(false);
  const [publisherFilter, setPublisherFilter] = useState("");
  type DetailState =
    | { kind: "chain"; id: number }
    | { kind: "local"; id: string }
    | { kind: "theme"; themeId: Exclude<AiThemeId, "custom"> }
    | null;
  const [detail, setDetail] = useState<DetailState>(null);

  const agent = useAiBasketAgentId(agentInput || (registry.wallet ?? ""));
  const options = useMemo(() => officialSymbolOptions(), []);
  const weightSum = legsWeightSum(legs);
  const weightOk = legs.length > 0 && legs.length <= BASKET_MAX_LEGS && weightSum === 10_000;
  const weightPct = Math.round(weightSum) / 100;
  const weightTone = legs.length === 0 ? "idle" : weightOk ? "ok" : "warn";

  const refreshExplanation = useCallback(
    (nextLegs: AiBasketLeg[], id: AiThemeId, source: "theme" | "custom" | "fork" | "share") => {
      if (!nextLegs.length) {
        setExplanation(null);
        return;
      }
      setExplanation(explainBasket({ themeId: id, legs: nextLegs, source }));
    },
    [],
  );

  const applyLegs = useCallback(
    (
      next: AiBasketLeg[],
      id: AiThemeId,
      labelKey: string,
      opts?: { hintKey?: string; source?: "theme" | "custom" | "fork" | "share"; fork?: ForkMeta },
    ) => {
      const source = opts?.source ?? "theme";
      setThemeId(id);
      setThemeLabel(labelKey);
      setLegs(next);
      setHint(opts?.hintKey ? opts.hintKey : next.length ? null : "请先选择主题或输入关键词。");
      setQuote(null);
      setQuoteError(null);
      setNotice(null);
      setShareUrl(null);
      setForkedFrom(opts?.fork ?? null);
      refreshExplanation(next, id, source);
      if (next.length) setMode("create");
    },
    [refreshExplanation],
  );

  useEffect(() => {
    setPublished(loadPublished());
  }, []);

  useEffect(() => {
    if (bootstrapped) return;
    const r = searchParams.get("r");
    const id = searchParams.get("id");
    const cid = searchParams.get("cid");
    if (r) {
      const decoded = decodeShareRecipe(r);
      if (decoded) {
        applyLegs(decoded.legs, decoded.themeId, decoded.themeLabel, {
          source: "share",
          fork: { kind: "share", id: "share" },
        });
        setNotice(tt("已从分享链接载入配方。"));
        setMode("create");
      } else {
        setHint("分享链接无效或标的不可用。");
      }
      setBootstrapped(true);
      return;
    }
    if (id) {
      const found = findPublished(id);
      if (found) {
        applyLegs(
          found.legs.map((l) => {
            const opt = options.find((o) => o.symbol === l.symbol);
            return {
              symbol: l.symbol,
              weightBps: l.weightBps,
              shallowDepth: Boolean(opt?.shallowDepth),
              name: opt?.name ?? l.symbol,
            };
          }),
          found.themeId,
          found.themeLabel,
          { source: "fork", fork: { kind: "local", id: found.id, publisher: found.address } },
        );
        setNotice(tt("已载入本机配方。"));
        setMode("create");
      }
      setBootstrapped(true);
      return;
    }
    if (cid != null && cid !== "") {
      const n = Number(cid);
      if (Number.isFinite(n) && registry.recipeCount != null) {
        const found = registry.chainRecipes.find((c) => c.id === n);
        if (found) {
          const nextLegs = found.legs
            .map((l) => {
              const symbol = l.symbol;
              if (!symbol) return null;
              const opt = options.find((o) => o.symbol === symbol);
              return {
                symbol,
                weightBps: l.bps,
                shallowDepth: Boolean(opt?.shallowDepth),
                name: opt?.name ?? symbol,
              };
            })
            .filter(Boolean) as AiBasketLeg[];
          if (nextLegs.length) {
            applyLegs(nextLegs, (found.themeId as AiThemeId) || "custom", found.themeLabel || "自定义主题", {
              source: "fork",
              fork: { kind: "chain", id: String(found.id), publisher: found.publisher },
            });
            setNotice(tt("已从链上配方载入。"));
            setMode("create");
          }
          setBootstrapped(true);
        } else if (!registry.loadingList) {
          setBootstrapped(true);
        }
      }
      return;
    }
    setBootstrapped(true);
  }, [applyLegs, bootstrapped, options, registry.chainRecipes, registry.loadingList, registry.recipeCount, searchParams, tt]);

  useEffect(() => {
    if (registry.wallet && !agentInput) setAgentInput(registry.wallet);
  }, [registry.wallet, agentInput]);

  const desk = useMemo(() => {
    const maxImpact =
      quote && quote.legs.length ? Math.max(...quote.legs.map((l) => Math.abs(l.priceImpactBps))) : null;
    return quoteDeskSummary({
      legs,
      quoteAccepted: quote ? quote.accepted : null,
      rejectReasons: quote?.rejectReasons ?? [],
      maxImpactBps: maxImpact,
    });
  }, [legs, quote]);

  const reasonLinesEnForAgi = useMemo(() => {
    if (!explanation) return [] as string[];
    const risks = explanation.riskKeys.map((k, i) => tt(k, explanation.riskArgs[i] ?? []));
    return [tt(explanation.thesisKey), tt(explanation.weightKey), ...risks];
  }, [explanation, tt]);

  const impactLinesForAgi = useMemo(() => {
    const lines = [
      tt(desk.concentrationKey),
      ...(desk.shallowKey ? [tt(desk.shallowKey, desk.shallowArgs)] : []),
      tt(desk.impactKey, desk.impactArgs),
      tt(desk.verdictKey, desk.verdictArgs.map((r) => tt(r))),
    ];
    return lines;
  }, [desk, tt]);

  const filteredChain = useMemo(() => {
    const q = publisherFilter.trim().toLowerCase();
    if (!q) return registry.chainRecipes;
    return registry.chainRecipes.filter(
      (c) =>
        c.publisher.toLowerCase().includes(q) ||
        c.themeId.toLowerCase().includes(q) ||
        (c.themeLabel || "").toLowerCase().includes(q) ||
        String(c.id).includes(q),
    );
  }, [publisherFilter, registry.chainRecipes]);

  const onChip = (id: (typeof AI_THEME_CHIPS)[number]["id"], labelKey: string) => {
    applyLegs(buildThemeBasket(id), id, labelKey, { source: "theme" });
  };

  const onGenerateCustom = () => {
    const result = buildCustomBasket(customText);
    applyLegs(result.legs, result.themeId, result.labelKey, {
      hintKey: result.hintKey,
      source: result.themeId === "custom" ? "custom" : "theme",
    });
  };

  const setWeightPct = (symbol: string, pct: number) => {
    const map = Object.fromEntries(legs.map((l) => [l.symbol, l.weightBps]));
    const nextMap = setLockedWeightBps(map, legs.map((l) => l.symbol), symbol, Math.round(pct * 100));
    const next = rebalanceLegs(
      legs.map((l) => l.symbol),
      nextMap,
    );
    setLegs(next);
    setQuote(null);
    setShareUrl(null);
    if (themeId) refreshExplanation(next, themeId, forkedFrom ? "fork" : "custom");
  };

  const removeLeg = (symbol: string) => {
    const rest = legs.filter((l) => l.symbol !== symbol).map((l) => l.symbol);
    if (rest.length === 0) {
      setLegs([]);
      setExplanation(null);
      return;
    }
    const next = rebalanceLegs(rest, Object.fromEntries(legs.map((l) => [l.symbol, l.weightBps])));
    setLegs(next);
    setQuote(null);
    setShareUrl(null);
    if (themeId) refreshExplanation(next, themeId, forkedFrom ? "fork" : "custom");
  };

  const equalize = () => {
    const next = rebalanceLegs(
      legs.map((l) => l.symbol),
      {},
    );
    setLegs(next);
    setQuote(null);
    setShareUrl(null);
    if (themeId) refreshExplanation(next, themeId, forkedFrom ? "fork" : "custom");
  };

  const addLeg = () => {
    const symbol = addSymbol.toUpperCase();
    if (!symbol || legs.some((l) => l.symbol === symbol)) return;
    if (legs.length >= BASKET_MAX_LEGS) {
      setNotice(tt("一只篮子最多 {0} 只代币。", [String(BASKET_MAX_LEGS)]));
      return;
    }
    const opt = options.find((o) => o.symbol === symbol);
    if (!opt) return;
    const next = rebalanceLegs(
      [...legs.map((l) => l.symbol), symbol],
      Object.fromEntries(legs.map((l) => [l.symbol, l.weightBps])),
    );
    setLegs(next);
    setAddSymbol("");
    setQuote(null);
    setShareUrl(null);
    if (themeId) refreshExplanation(next, themeId, forkedFrom ? "fork" : "custom");
  };

  const runQuote = async () => {
    if (!weightOk) return;
    const usd = Number(notional);
    if (!(usd > 0)) {
      setQuoteError(tt("请输入大于 0 的预览金额。"));
      return;
    }
    setQuoting(true);
    setQuoteError(null);
    try {
      const res = await fetchBasketQuote({
        side: "buy",
        notionalUsd: usd,
        legs: legs.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps })),
        venue: "mainnet",
      });
      if (!res.ok) {
        setQuote(null);
        setQuoteError(res.error || tt("询价失败"));
      } else {
        setQuote(res.quote);
      }
    } catch (e) {
      setQuote(null);
      setQuoteError(e instanceof Error ? e.message : tt("询价失败"));
    } finally {
      setQuoting(false);
    }
  };

  const copyText = async (text: string, okMsg: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(okMsg);
    } catch {
      setNotice(tt("复制失败，请手动选择文本。"));
    }
  };

  const confirmToTrade = () => {
    if (!weightOk || !themeId) return;
    writeHandoff({
      v: 1,
      themeId,
      themeLabel,
      symbols: legs.map((l) => l.symbol),
      weightsBps: Object.fromEntries(legs.map((l) => [l.symbol, l.weightBps])),
      notional: Number(notional) > 0 ? Number(notional) : 100,
      createdAt: Date.now(),
    });
    setNotice(tt("已交接至交易页，正在打开并预填篮子…"));
    router.push("/trade");
  };

  const publishLocal = () => {
    if (!weightOk || agent.status !== "pass" || !agent.normalized || !themeId) return;
    const recipe: AiPublishedRecipe = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      themeId,
      themeLabel,
      address: agent.normalized,
      legs: legs.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps })),
      createdAt: Date.now(),
      source: "local",
    };
    setPublished(savePublished(recipe));
    const encoded = encodeShareRecipe({
      themeId,
      themeLabel,
      legs: recipe.legs,
    });
    setShareUrl(buildShareUrl(window.location.origin, encoded));
    setNotice(tt("已发布到公开配方库（本机）。可复制分享链接。"));
  };

  const publishOnchain = async () => {
    if (!weightOk || agent.status !== "pass" || !themeId) return;
    if (!registry.isConnected) {
      openConnectModal?.();
      setNotice(tt("请先连接持有 Agent ID 的钱包以发布到链上。"));
      return;
    }
    const hash = await registry.publish({
      themeId,
      themeLabel,
      symbols: legs.map((l) => l.symbol),
      weightsBps: legs.map((l) => l.weightBps),
    });
    if (hash && agent.normalized) {
      const recipe: AiPublishedRecipe = {
        id: `chain-${hash.slice(2, 10)}`,
        themeId,
        themeLabel,
        address: agent.normalized,
        legs: legs.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps })),
        createdAt: Date.now(),
        source: "chain",
        txHash: hash,
      };
      setPublished(savePublished(recipe));
      setNotice(tt("链上发布交易已提交，等待确认。"));
    } else if (registry.error) {
      setNotice(tt(registry.error));
    }
  };

  const copyOnchainAgi = async () => {
    if (!weightOk || !themeId) return;
    const instr = registry.agiInstruction({
      themeId,
      themeLabel,
      symbols: legs.map((l) => l.symbol),
      weightsBps: legs.map((l) => l.weightBps),
      reasonLines: reasonLinesEnForAgi,
      impactLines: impactLinesForAgi,
    });
    await copyText(instr, tt("已复制给币安 AGI 的链上发布指令"));
  };

  const loadChainRecipe = (recipe: (typeof registry.chainRecipes)[number]) => {
    const nextLegs = recipe.legs
      .map((l) => {
        const symbol = l.symbol;
        if (!symbol) return null;
        const opt = options.find((o) => o.symbol === symbol);
        return {
          symbol,
          weightBps: l.bps,
          shallowDepth: Boolean(opt?.shallowDepth),
          name: opt?.name ?? symbol,
        };
      })
      .filter(Boolean) as AiBasketLeg[];
    if (!nextLegs.length) {
      setNotice(tt("该链上配方缺少可识别的官方标的。"));
      return;
    }
    applyLegs(nextLegs, (recipe.themeId as AiThemeId) || "custom", recipe.themeLabel || "自定义主题", {
      source: "fork",
      fork: { kind: "chain", id: String(recipe.id), publisher: recipe.publisher },
    });
    setNotice(tt("已复制为草稿：可编辑后由你的 Agent ID 发布。"));
    setMode("create");
  };

  const makeShare = async () => {
    if (!weightOk || !themeId) return;
    const encoded = encodeShareRecipe({
      themeId,
      themeLabel,
      legs: legs.map((l) => ({ symbol: l.symbol, weightBps: l.weightBps })),
    });
    const url = buildShareUrl(window.location.origin, encoded);
    setShareUrl(url);
    await copyText(url, tt("已复制分享链接"));
  };

  const loadRecipe = (recipe: AiPublishedRecipe) => {
    applyLegs(
      recipe.legs.map((l) => {
        const opt = options.find((o) => o.symbol === l.symbol);
        return {
          symbol: l.symbol,
          weightBps: l.weightBps,
          shallowDepth: Boolean(opt?.shallowDepth),
          name: opt?.name ?? l.symbol,
        };
      }),
      recipe.themeId,
      recipe.themeLabel,
      { source: "fork", fork: { kind: "local", id: recipe.id, publisher: recipe.address } },
    );
    setNotice(tt("已复制为草稿：可编辑后由你的 Agent ID 发布。"));
    setMode("create");
  };

  const agentStatusText = (() => {
    switch (agent.status) {
      case "idle":
        return tt("填入持有币安 Agent ID 的钱包地址，只读校验，不连接钱包。");
      case "invalid":
        return tt("地址格式无效。");
      case "checking":
        return tt("正在读取 Agent ID…");
      case "pass":
        return tt("已通过：该地址持有官方 Agent ID。");
      case "fail":
        return tt("未通过：该地址未持有官方 Agent ID。");
      default:
        return "";
    }
  })();

  const slices = legs.map((l) => ({ key: l.symbol, label: l.symbol, bps: l.weightBps }));

  const priceCell = (symbol: string, compact = false) => {
    if (prices.loading && !prices.bySymbol.size) {
      return (
        <span className={clsx("sf-ai-px tabular-nums", compact ? "text-[11px]" : "text-[12.5px]")} aria-busy>
          …
        </span>
      );
    }
    const px = prices.get(symbol);
    const price = px?.priceUsd;
    const ch = px?.change24hPct;
    return (
      <span className={clsx("sf-ai-px inline-flex items-baseline gap-1.5 tabular-nums", compact ? "text-[11px]" : "text-[12.5px]")}>
        <span className="sf-ai-px-price font-semibold text-text">
          {price != null && price > 0 ? `$${formatNumber(price, price >= 100 ? 2 : 4)}` : "—"}
        </span>
        <span className={clsx("sf-ai-px-chg font-semibold", ch == null ? "sf-ai-px-muted" : ch >= 0 ? "sf-ai-px-up" : "sf-ai-px-down")}>
          {ch == null ? "—" : formatPct(ch)}
        </span>
      </span>
    );
  };

  const changeMap = useMemo(() => {
    const m = new Map<string, number | null>();
    for (const [sym, px] of prices.bySymbol) m.set(sym, px.change24hPct);
    return m;
  }, [prices.bySymbol]);

  const basketChange24h = useMemo(() => {
    if (!legs.length) return null;
    return weightedChange24h(legs, changeMap);
  }, [legs, changeMap]);

  const splits = useMemo(() => {
    const n = Number(notional);
    return notionalSplits(legs, Number.isFinite(n) && n > 0 ? n : 0);
  }, [legs, notional]);

  const activeThemeProfile = useMemo(() => {
    if (!themeId || themeId === "custom") return null;
    return getThemeProfile(themeId);
  }, [themeId]);

  const detailChain = detail?.kind === "chain" ? registry.chainRecipes.find((c) => c.id === detail.id) : null;
  const detailLocal = detail?.kind === "local" ? published.find((x) => x.id === detail.id) : null;
  const detailTheme = detail?.kind === "theme" ? getThemeProfile(detail.themeId) : null;



  return (
    <div className="sf-ai-flagship mx-auto w-full max-w-[1180px] space-y-5 pb-[calc(6.5rem+env(safe-area-inset-bottom,0px))] lg:pb-14">
      <header className="sf-ai-basket-hero relative overflow-hidden rounded-[20px] border border-border px-5 pb-5 pt-5 sm:px-8 sm:pb-7 sm:pt-7">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-wide text-dim">
          <span className="sf-ai-basket-step">AI</span>
          <span>{tt("Agent ID 是篮子的作者")}</span>
          <span className="text-white/20">·</span>
          <span>{tt("规则主题组篮 · 非大模型诊断")}</span>
          <span className="text-white/20">·</span>
          <span>{tt("不自动下单")}</span>
        </div>
        <h1 className="sf-display sf-ai-hero-title mt-3 text-[28px] font-semibold leading-tight tracking-tight sm:mt-4 sm:text-[40px] sm:leading-[1.12]">
          {tt("AI 篮子")}
        </h1>
        <p className="mt-2 max-w-[44rem] text-[14px] leading-relaxed text-muted sm:text-[15px]">
          {tt("先浏览链上 Agent 配方，或用主题规则生成可编辑篮子；预检冲击后进入交易预填。持有官方 Agent ID 的地址可自行确认上链发布。")}
        </p>
        <div className="mt-5 flex flex-wrap gap-2">
          <button
            type="button"
            className={`sf-ai-mode-tab ${mode === "browse" ? "is-active" : ""}`}
            onClick={() => setMode("browse")}
          >
            {tt("浏览配方")}
            <span className="ml-1.5 tabular-nums opacity-80">{registry.loadingList ? "…" : (registry.recipeCount ?? 0)}</span>
          </button>
          <button type="button" className={`sf-ai-mode-tab ${mode === "create" ? "is-active" : ""}`} onClick={() => setMode("create")}>
            {tt("创作篮子")}
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2 text-[12px] text-dim">
          <span className="sf-ai-pill">{tt("官方 27 标的")}</span>
          <span className="sf-ai-pill">{tt("冲击预检")}</span>
          <span className="sf-ai-pill">{tt("交易页预填")}</span>
          <span className="sf-ai-pill">Agent ID</span>
          <span className="sf-ai-pill sf-ai-pill--accent">
            {tt("链上配方")} {registry.loadingList ? "…" : (registry.recipeCount ?? "…")}
          </span>
        </div>
      </header>

      {mode === "browse" ? (
        <section className="sf-ai-panel sf-surface space-y-4 rounded-[16px] p-4 sm:p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-[16px] font-semibold tracking-tight">{tt("公开配方库")}</h2>
              <p className="mt-1 max-w-xl text-[12.5px] leading-relaxed text-dim">
                {tt("这是公开的 Agent 配方库：持有官方 Agent ID 的地址发布后会出现在这里。可载入为草稿、编辑后再由你的 ID 发布。")}
              </p>
            </div>
            <button type="button" className="sf-btn sf-btn-primary min-h-[42px] px-4 text-[13px] font-semibold" onClick={() => setMode("create")}>
              {tt("去创作篮子")}
            </button>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={publisherFilter}
              onChange={(e) => setPublisherFilter(e.target.value)}
              placeholder={tt("按发布者 / 主题 / 链上 id 筛选")}
              className="sf-input min-h-[44px] flex-1 rounded-[12px] px-3 text-[13px]"
            />
          </div>
          {registry.loadingList ? (
            <div className="sf-ai-empty rounded-[14px] px-4 py-10 text-center text-[13px] text-dim">{tt("加载链上配方…")}</div>
          ) : filteredChain.length === 0 && published.length === 0 ? (
                        <div className="sf-ai-workbench space-y-4">
              <div className="sf-ai-workbench-banner rounded-[14px] border border-accent/25 bg-accent/[0.08] px-4 py-3 sm:px-5 sm:py-3.5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 max-w-2xl">
                    <p className="text-[14px] font-semibold tracking-tight text-text">{tt("工作台：浏览别人的 Agent 配方，或立刻用主题规则开组")}</p>
                    <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
                      {tt("链上库目前还没有人发布。下方是官方主题预览（尚未上链）；点卡进入创作。有官方 Agent ID 后再上链，配方会出现在此库。")}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button type="button" className="sf-btn sf-btn-primary sf-ai-basket-cta min-h-[42px] px-4 text-[13px] font-semibold" onClick={() => setMode("create")}>
                      {tt("开始创作")}
                    </button>
                    {THEME_BASKET_REGISTRY_READY ? (
                      <a href={SOURCIFY_URL} target="_blank" rel="noreferrer" className="sf-btn min-h-[42px] px-3 text-[12.5px] text-muted">
                        {tt("查看合约（Sourcify）")}
                      </a>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {allThemeProfiles().map((profile) => {
                  const previewLegs = buildThemeBasket(profile.id);
                  const ch = weightedChange24h(previewLegs, changeMap);
                  return (
                    <article key={profile.id} className="sf-ai-theme-card rounded-[14px] border border-white/10 bg-black/30 p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-[15px] font-semibold tracking-tight text-text">{tt(profile.labelKey)}</h3>
                            <span className="sf-ai-preview-badge">{tt("官方主题预览，尚未上链")}</span>
                          </div>
                          <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{tt(profile.blurbKey)}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-[10.5px] font-semibold uppercase tracking-wide text-dim">{tt("加权 24h")}</div>
                          <div
                            className={clsx(
                              "sf-display mt-0.5 text-[16px] font-semibold tabular-nums",
                              ch == null ? "sf-ai-px-muted" : ch >= 0 ? "sf-ai-px-up" : "sf-ai-px-down",
                            )}
                          >
                            {prices.loading && !prices.bySymbol.size ? "…" : ch == null ? "—" : formatPct(ch)}
                          </div>
                        </div>
                      </div>
                      <p className="mt-2 text-[11.5px] text-muted">
                        {tt("成分")}：{profile.symbols.join(" · ") || "—"}
                      </p>
                      <p className="mt-1 text-[11.5px] text-dim">{tt(profile.weightRuleKey)}</p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          className="sf-btn sf-btn-primary min-h-[38px] px-3 text-[12.5px] font-semibold"
                          onClick={() => {
                            onChip(profile.id, profile.labelKey);
                            setMode("create");
                          }}
                        >
                          {tt("用此主题开组")}
                        </button>
                        <button type="button" className="sf-btn min-h-[38px] px-3 text-[12.5px]" onClick={() => setDetail({ kind: "theme", themeId: profile.id })}>
                          {tt("查看组成说明")}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <div className="sf-ai-empty sf-ai-library-empty rounded-[14px] px-4 py-7 text-center">
                <p className="text-[15px] font-semibold text-text">{tt("链上配方尚空")}</p>
                <p className="mx-auto mt-1.5 max-w-md text-[12.5px] leading-relaxed text-muted">
                  {tt("不是功能未完成——是还没有 Agent ID 地址发布。创作并预检后，持 ID 可自行确认上链。")}
                </p>
              </div>
            </div>
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2">
              {filteredChain.map((item) => (
                <li key={`c-${item.id}`} className="sf-ai-recipe-card rounded-[14px] border border-accent/20 bg-accent/5 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold">{tt(item.themeLabel || item.themeId)}</div>
                      <div className="mt-1 text-[11.5px] text-dim">
                        {tt("链上 · #{0}", [String(item.id)])}
                        {" · "}
                        {tt("发布者 {0}", [shortAddress(item.publisher)])}
                      </div>
                      <div className="mt-1.5 truncate text-[11.5px] text-muted">
                        {item.legs.map((l) => l.symbol || "?").join(" · ")}
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                        {item.legs.slice(0, 4).map((l) =>
                          l.symbol ? (
                            <span key={l.symbol} className="inline-flex items-center gap-1 text-[11px]">
                              <span className="font-semibold text-text">{l.symbol}</span>
                              {priceCell(l.symbol, true)}
                            </span>
                          ) : null,
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      <button type="button" onClick={() => setDetail({ kind: "chain", id: item.id })} className="rounded-full border border-accent/35 px-2.5 py-1 text-[11.5px] text-accent hover:text-text">
                        {tt("详情")}
                      </button>
                      <button type="button" onClick={() => loadChainRecipe(item)} className="rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted hover:text-text">
                        {tt("复制为草稿")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyText(`${window.location.origin}/ai/basket?cid=${item.id}`, tt("已复制分享链接"))}
                        className="rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted hover:text-text"
                      >
                        {tt("分享")}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
              {published.map((item) => (
                <li key={item.id} className="sf-ai-recipe-card rounded-[14px] border border-white/8 bg-black/20 px-3.5 py-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="truncate text-[14px] font-semibold">{tt(item.themeLabel)}</div>
                      <div className="mt-1 text-[11.5px] text-dim">
                        {item.source === "chain" ? tt("链上") : tt("本机配方")}
                        {" · "}
                        {tt("发布者 {0}", [shortAddress(item.address)])}
                      </div>
                      <div className="mt-1.5 truncate text-[11.5px] text-muted">{item.legs.map((l) => l.symbol).join(" · ")}</div>
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
                        {item.legs.slice(0, 4).map((l) => (
                          <span key={l.symbol} className="inline-flex items-center gap-1 text-[11px]">
                            <span className="font-semibold text-text">{l.symbol}</span>
                            {priceCell(l.symbol, true)}
                          </span>
                        ))}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      <button type="button" onClick={() => setDetail({ kind: "local", id: item.id })} className="rounded-full border border-accent/35 px-2.5 py-1 text-[11.5px] text-accent hover:text-text">
                        {tt("详情")}
                      </button>
                      <button type="button" onClick={() => loadRecipe(item)} className="rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted hover:text-text">
                        {tt("复制为草稿")}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          const encoded = encodeShareRecipe({
                            themeId: item.themeId,
                            themeLabel: item.themeLabel,
                            legs: item.legs,
                          });
                          void copyText(buildShareUrl(window.location.origin, encoded), tt("已复制分享链接"));
                        }}
                        className="rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted hover:text-text"
                      >
                        {tt("分享")}
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {mode === "create" ? (
        <div className="sf-ai-basket-shell">
          <div className="space-y-4">
            <section className="sf-ai-panel sf-surface space-y-3 rounded-[16px] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className="sf-ai-basket-step">1</span>
                  {tt("选择主题")}
                </div>
                <button type="button" className="text-[12px] text-accent hover:underline" onClick={() => setMode("browse")}>
                  {tt("返回配方库")}
                </button>
              </div>
              {forkedFrom ? (
                <div className="sf-ai-fork-banner rounded-[12px] border border-accent/25 bg-accent/10 px-3 py-2 text-[12.5px] text-accent">
                  {forkedFrom.kind === "chain"
                    ? tt("草稿来自链上配方 #{0}{1} — 编辑后由你的 Agent ID 发布（合约仅追加，不改原配方）。", [
                        forkedFrom.id,
                        forkedFrom.publisher ? ` · ${shortAddress(forkedFrom.publisher)}` : "",
                      ])
                    : tt("草稿来自已有配方 — 编辑后由你的 Agent ID 发布。")}
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                {AI_THEME_CHIPS.map((chip) => (
                  <button
                    key={chip.id}
                    type="button"
                    onClick={() => onChip(chip.id, chip.labelKey)}
                    className={`sf-ai-basket-chip ${themeId === chip.id && !forkedFrom ? "is-active" : ""}`}
                  >
                    {tt(chip.labelKey)}
                  </button>
                ))}
              </div>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder={tt("或输入主题 / 代号，如 AI 芯片、NVDAB")}
                  className="sf-input min-h-[46px] flex-1 rounded-[12px] px-3 text-[13px]"
                  onKeyDown={(e) => {
                    if (e.key === "Enter") onGenerateCustom();
                  }}
                />
                <button type="button" onClick={onGenerateCustom} className="sf-btn sf-btn-primary min-h-[46px] shrink-0 px-5 text-[13px] font-semibold">
                  {tt("生成建议")}
                </button>
              </div>
              {hint ? <p className="text-[12.5px] text-amber-300/90">{tt(hint)}</p> : null}
              {activeThemeProfile ? (
                <div className="sf-ai-theme-compose rounded-[12px] border border-white/10 bg-black/25 px-3.5 py-3">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("主题组成说明")}</div>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-text">{tt(activeThemeProfile.compositionKey)}</p>
                  <p className="mt-1.5 text-[12px] text-muted">{tt(activeThemeProfile.weightRuleKey)}</p>
                  <p className="mt-1 text-[11.5px] text-dim">
                    {tt("成分")}：{activeThemeProfile.symbols.join(" · ")}
                  </p>
                </div>
              ) : null}
            </section>

            <section className="sf-ai-panel sf-surface space-y-4 rounded-[16px] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className="sf-ai-basket-step">2</span>
                  {tt("篮子编辑")}
                </div>
                <div className="flex items-center gap-2 text-[12px]">
                  <span key={weightSum} className={`sf-ai-weight-badge sf-ai-weight-flash is-${weightTone}`}>
                    {weightOk ? tt("已对齐 100%") : tt("权重合计 {0}%", [String(weightPct)])}
                  </span>
                  <button type="button" onClick={equalize} disabled={legs.length === 0} className="rounded-full border border-border px-3 py-1 text-[12px] text-muted disabled:opacity-40">
                    {tt("等权")}
                  </button>
                </div>
              </div>

              {legs.length === 0 ? (
                <div className="sf-ai-empty rounded-[14px] px-4 py-10 text-center">
                  <div className="sf-ai-empty-orb mx-auto mb-3" aria-hidden />
                  <p className="text-[14px] font-semibold text-text">{tt("尚未生成篮子")}</p>
                  <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-dim">
                    {tt("点击主题开始，或输入关键词生成可编辑篮子。")}
                  </p>
                </div>
              ) : (
                <>
                  {explanation ? (
                    <div className="sf-ai-reason rounded-[14px] border border-white/8 bg-black/25 px-3.5 py-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("组篮理由（规则可解释）")}</div>
                      <p className="mt-1.5 text-[13px] leading-relaxed text-text">{tt(explanation.thesisKey)}</p>
                      <p className="mt-1 text-[12.5px] text-muted">{tt(explanation.weightKey)}</p>
                      <ul className="mt-2 space-y-1 text-[12.5px] text-dim">
                        {explanation.riskKeys.map((k, i) => (
                          <li key={`${k}-${i}`}>· {tt(k, explanation.riskArgs[i] ?? [])}</li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11.5px] text-dim">{tt("以上由确定规则生成，不是大模型选股，也不构成收益承诺。")}</p>
                    </div>
                  ) : null}
                  {legs.length > 0 ? (
                    <div className="sf-ai-summary rounded-[14px] border border-white/10 bg-black/25 px-3.5 py-3">
                      <div className="flex flex-wrap items-end justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("篮子摘要")}</div>
                          <div className="mt-1 text-[13px] font-semibold text-text">
                            {tt("加权 24h")}{" "}
                            <span
                              className={clsx(
                                "tabular-nums",
                                basketChange24h == null ? "sf-ai-px-muted" : basketChange24h >= 0 ? "sf-ai-px-up" : "sf-ai-px-down",
                              )}
                            >
                              {prices.loading && !prices.bySymbol.size ? "…" : basketChange24h == null ? "—" : formatPct(basketChange24h)}
                            </span>
                          </div>
                          <p className="mt-1 text-[12px] text-muted">{tt(desk.concentrationKey)}</p>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("名义拆分")}</div>
                          <div className="sf-display mt-0.5 text-[16px] font-semibold tabular-nums text-text">
                            ${formatNumber(Number(notional) > 0 ? Number(notional) : 0, 2)}
                          </div>
                        </div>
                      </div>
                      <ul className="mt-2.5 space-y-1.5">
                        {splits.map((s) => (
                          <li key={s.symbol} className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                            <span className="font-semibold text-text">
                              {s.symbol} · {(s.weightBps / 100).toFixed(2)}%
                            </span>
                            <span className="tabular-nums text-muted">
                              ${formatNumber(s.amountUsd, 2)}
                              <span className="ml-2">{priceCell(s.symbol, true)}</span>
                            </span>
                          </li>
                        ))}
                      </ul>
                      <p className="mt-2 text-[11px] text-dim">{tt("加权涨跌仅计入已有 24h 数据的腿；缺价不按 0 凑。名义拆分为预检示意，非成交保证。")}</p>
                    </div>
                  ) : null}
                  <div className="grid gap-4 sm:grid-cols-[148px_minmax(0,1fr)] sm:items-start">
                    <div className="flex flex-col items-center gap-2">
                      <AllocationRing
                        slices={slices}
                        tone={weightTone === "ok" ? "ok" : weightTone === "warn" ? "warn" : "idle"}
                        centerLabel={`${weightPct}%`}
                        centerSub={
                          basketChange24h == null
                            ? tt("分配预览")
                            : `${tt("分配预览")} · ${formatPct(basketChange24h)}`
                        }
                      />
                      <p className="text-center text-[11px] text-dim">
                        {legs.length}/{BASKET_MAX_LEGS} · {tt("官方标的 · 可改权重")}
                      </p>
                    </div>
                    <ul className="space-y-2">
                      {legs.map((leg, idx) => (
                        <li key={leg.symbol} className="sf-ai-basket-leg sf-ai-leg-row px-3 py-2.5">
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span className="sf-ai-leg-dot" style={{ background: allocationColor(idx) }} aria-hidden />
                            <TokenAvatar symbol={leg.symbol} label={leg.name} className="h-8 w-8 text-[10px]" />
                            <div className="min-w-0">
                              <div className="truncate text-[13px] font-semibold tracking-tight text-text">
                                {leg.symbol}
                                {leg.shallowDepth ? <span className="ml-2 text-[11px] font-medium text-amber-300">{tt("浅池")}</span> : null}
                              </div>
                              <div className="truncate text-[11.5px] text-muted">{leg.name}</div>
                              <div className="mt-0.5">{priceCell(leg.symbol, true)}</div>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <div className="sf-ai-leg-bar hidden sm:block" aria-hidden>
                              <i style={{ width: `${Math.min(100, leg.weightBps / 100)}%`, background: allocationColor(idx) }} />
                            </div>
                            <input
                              type="number"
                              min={0.01}
                              max={100}
                              step={0.01}
                              value={Number((leg.weightBps / 100).toFixed(2))}
                              onChange={(e) => setWeightPct(leg.symbol, Number(e.target.value))}
                              className="sf-input w-[72px] rounded-[10px] px-2 py-1.5 text-right text-[12.5px] tabular-nums"
                            />
                            <span className="text-[12px] text-dim">%</span>
                            <button type="button" onClick={() => removeLeg(leg.symbol)} className="rounded-full border border-border px-2.5 py-1 text-[11.5px] text-muted hover:text-text">
                              {tt("移除")}
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </div>
                </>
              )}

              <div className="flex flex-col gap-2 sm:flex-row">
                <select value={addSymbol} onChange={(e) => setAddSymbol(e.target.value)} className="sf-input min-h-[44px] flex-1 rounded-[12px] px-3 text-[13px]">
                  <option value="">{tt("添加官方标的…")}</option>
                  {options
                    .filter((o) => !legs.some((l) => l.symbol === o.symbol))
                    .map((o) => (
                      <option key={o.symbol} value={o.symbol}>
                        {o.symbol} — {o.name}
                        {o.shallowDepth ? ` (${tt("浅池")})` : ""}
                      </option>
                    ))}
                </select>
                <button type="button" onClick={addLeg} disabled={!addSymbol} className="sf-btn min-h-[44px] px-4 text-[13px] disabled:opacity-40">
                  {tt("加入腿")}
                </button>
              </div>
            </section>

            <section className="sf-ai-panel sf-ai-desk sf-surface space-y-3 rounded-[16px] p-4 sm:p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-[13px] font-semibold">
                  <span className="sf-ai-basket-step">3</span>
                  {tt("询价台")}
                </div>
                <span className="text-[11.5px] text-dim">{tt("冲击预检")} · {tt("不会下单")}</span>
              </div>
              <div className="grid gap-2 rounded-[12px] border border-white/8 bg-black/20 px-3 py-2.5 text-[12.5px] leading-relaxed text-muted">
                <div>{tt(desk.concentrationKey)}</div>
                {desk.shallowKey ? <div>{tt(desk.shallowKey, desk.shallowArgs)}</div> : null}
                <div>{tt(desk.impactKey, desk.impactArgs)}</div>
                <div className={quote?.accepted === false ? "text-rose-300/90" : quote?.accepted ? "text-emerald-300/90" : ""}>
                  {tt(desk.verdictKey, desk.verdictArgs.map((r) => tt(r)))}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                <label className="block space-y-1.5">
                  <span className="text-[11.5px] font-semibold uppercase tracking-wide text-dim">{tt("名义金额")} (USDT)</span>
                  <input
                    value={notional}
                    onChange={(e) => setNotional(e.target.value)}
                    className="sf-input sf-display min-h-[48px] w-full rounded-[12px] px-3 text-[20px] font-semibold tabular-nums"
                    inputMode="decimal"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => void runQuote()}
                  disabled={!weightOk || quoting}
                  className="sf-btn sf-btn-primary min-h-[48px] px-5 text-[13px] font-semibold disabled:opacity-40"
                >
                  {quoting ? tt("询价中…") : tt("询价预览")}
                </button>
              </div>
              {quoteError ? <p className="text-[12.5px] text-rose-300/90">{quoteError}</p> : null}
              {quote ? (
                <div className="sf-ai-desk-result space-y-3 rounded-[14px] border border-white/8 bg-black/25 p-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("整单状态")}</div>
                      <div className={`mt-0.5 text-[14px] font-semibold ${quote.accepted ? "text-emerald-300" : "text-rose-300"}`}>
                        {quote.accepted ? tt("可通过预检") : tt("整单被拒")}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("名义金额")}</div>
                      <div className="sf-display mt-0.5 text-[18px] font-semibold tabular-nums">
                        ${quote.notionalUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })}
                      </div>
                    </div>
                  </div>
                  {quote.rejectReasons?.length ? (
                    <ul className="space-y-1 rounded-[10px] border border-rose-400/20 bg-rose-500/5 px-3 py-2 text-[12.5px] text-rose-200/90">
                      {quote.rejectReasons.map((r) => (
                        <li key={r}>{tt(r)}</li>
                      ))}
                    </ul>
                  ) : null}
                  <div>
                    <div className="mb-2 text-[11.5px] font-semibold uppercase tracking-wide text-dim">{tt("每腿冲击")}</div>
                    <ul className="space-y-2">
                      {quote.legs.map((leg) => {
                        const pct = Math.min(100, Math.abs(leg.priceImpactBps) / 30);
                        return (
                          <li key={leg.symbol} className="sf-ai-impact-row">
                            <div className="flex items-center gap-2">
                              <TokenAvatar symbol={leg.symbol} className="h-6 w-6 text-[9px]" />
                              <span className="text-[12.5px] font-semibold">{leg.symbol}</span>
                              <span className="text-[11px] text-dim">{leg.status}</span>
                            </div>
                            <div className="flex min-w-[140px] flex-1 items-center gap-2 sm:max-w-[220px]">
                              <div className="sf-ai-impact-track">
                                <i style={{ width: `${pct}%` }} />
                              </div>
                              <span className="w-[58px] text-right text-[12px] tabular-nums text-muted">
                                {tt("冲击 {0}%", [(leg.priceImpactBps / 100).toFixed(2)])}
                              </span>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              ) : null}
            </section>
          </div>

          <aside className="sf-ai-basket-rail space-y-4">
            <section className="sf-ai-panel sf-ai-confirm sf-surface space-y-3 rounded-[16px] p-4 sm:p-5">
              <div className="text-[13px] font-semibold tracking-tight">{tt("确认轨")}</div>
              <p className="text-[12.5px] leading-relaxed text-dim">
                {tt("确认后写入交接数据并打开交易页，自动勾选本篮子。网页不会代你下单。")}
              </p>
              <button
                type="button"
                disabled={!weightOk}
                onClick={confirmToTrade}
                className="sf-btn sf-btn-primary sf-ai-basket-cta min-h-[50px] w-full px-4 text-[14px] font-semibold disabled:opacity-40"
              >
                {tt("进入交易并预填")}
              </button>
              <div className="grid grid-cols-1 gap-2">
                <button
                  type="button"
                  disabled={!weightOk}
                  onClick={() => void copyText(basketSummaryText(legs, tt(themeLabel || "自定义主题")), tt("已复制篮子摘要"))}
                  className="sf-btn min-h-[40px] px-3 text-[12px] disabled:opacity-40"
                >
                  {tt("复制篮子摘要")}
                </button>
                <button
                  type="button"
                  disabled={!weightOk}
                  onClick={() =>
                    void copyText(
                      agiInstructionText(legs, tt(themeLabel || "自定义主题"), {
                        reasonLines: reasonLinesEnForAgi,
                        impactLines: impactLinesForAgi,
                      }),
                      tt("已复制给币安 AGI"),
                    )
                  }
                  className="sf-btn min-h-[40px] px-3 text-[12px] disabled:opacity-40"
                >
                  {tt("复制给币安 AGI")}
                </button>
                <button type="button" disabled={!weightOk} onClick={() => void makeShare()} className="sf-btn min-h-[40px] px-3 text-[12px] disabled:opacity-40">
                  {tt("复制分享链接")}
                </button>
              </div>
              {shareUrl ? <p className="break-all text-[11px] text-dim">{shareUrl}</p> : null}
            </section>

            <section className="sf-ai-panel sf-ai-identity sf-surface space-y-3 rounded-[16px] p-4 sm:p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[13px] font-semibold tracking-tight">{tt("身份与链上发布")}</div>
                  <p className="mt-1 text-[12px] leading-relaxed text-dim">{tt("官方 Agent ID 门禁")}</p>
                </div>
                <span className={`sf-ai-id-chip is-${agent.status}`}>
                  {agent.status === "pass" ? "PASS" : agent.status === "fail" ? "FAIL" : agent.status === "checking" ? "…" : "ID"}
                </span>
              </div>
              <label className="block space-y-1.5">
                <span className="text-[11.5px] font-semibold text-dim">{tt("币安 Agent 钱包地址")}</span>
                <input
                  value={agentInput}
                  onChange={(e) => setAgentInput(e.target.value.trim())}
                  placeholder="0x…"
                  className="sf-input min-h-[44px] w-full rounded-[12px] px-3 font-mono text-[12.5px]"
                />
              </label>
              <p
                className={`text-[12.5px] ${
                  agent.status === "pass"
                    ? "text-emerald-300/90"
                    : agent.status === "fail" || agent.status === "invalid"
                      ? "text-rose-300/90"
                      : "text-dim"
                }`}
              >
                {agentStatusText}
              </p>
              <button type="button" disabled={!weightOk || agent.status !== "pass"} onClick={publishLocal} className="sf-btn min-h-[42px] w-full px-4 text-[13px] disabled:opacity-40">
                {tt("发布到本机配方库")}
              </button>
              <button
                type="button"
                disabled={!weightOk || agent.status !== "pass" || registry.state === "writing" || registry.state === "confirming"}
                onClick={() => void publishOnchain()}
                className="sf-btn sf-btn-primary min-h-[44px] w-full px-4 text-[13px] font-semibold disabled:opacity-40"
              >
                {registry.state === "writing" || registry.state === "confirming" ? tt("链上发布中…") : tt("连接钱包并发布到链上")}
              </button>
              <button type="button" disabled={!weightOk} onClick={() => void copyOnchainAgi()} className="sf-btn min-h-[40px] w-full px-4 text-[12.5px] disabled:opacity-40">
                {tt("复制给币安 AGI 的链上发布指令")}
              </button>
              <p className="text-[11.5px] leading-relaxed text-dim">
                {tt("链上发布需你在钱包中确认交易。不托管资产，不绕过确认。")}
                {THEME_BASKET_REGISTRY_READY ? (
                  <>
                    {" · "}
                    <a href={SOURCIFY_URL} target="_blank" rel="noreferrer" className="text-accent hover:underline">
                      {tt("查看合约（Sourcify）")}
                    </a>
                  </>
                ) : null}
              </p>
            </section>
          </aside>
        </div>
      ) : null}

      {notice ? (
        <div className="sf-ai-toast fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom,0px))] left-1/2 z-40 max-w-[min(92vw,420px)] -translate-x-1/2 rounded-full border border-accent/30 bg-[#10131A]/95 px-4 py-2 text-center text-[12.5px] text-accent shadow-lg backdrop-blur lg:bottom-6">
          {notice}
        </div>
      ) : null}

      {mode === "create" ? (
        <div className="sf-ai-mobile-cta lg:hidden">
          <button
            type="button"
            disabled={!weightOk}
            onClick={confirmToTrade}
            className="sf-btn sf-btn-primary sf-ai-basket-cta min-h-[48px] w-full text-[14px] font-semibold disabled:opacity-40"
          >
            {tt("进入交易并预填")}
          </button>
        </div>
      ) : null}


      {detail ? (
        <div className="sf-ai-detail-overlay" role="dialog" aria-modal="true">
          <button type="button" className="sf-ai-detail-backdrop" aria-label={tt("关闭")} onClick={() => setDetail(null)} />
          <div className="sf-ai-detail-sheet sf-surface">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("配方详情")}</div>
                <h3 className="sf-display mt-1 text-[20px] font-semibold tracking-tight text-text">
                  {detail.kind === "theme"
                    ? tt(detailTheme?.labelKey || "")
                    : detail.kind === "chain"
                      ? tt(detailChain?.themeLabel || detailChain?.themeId || "")
                      : tt(detailLocal?.themeLabel || "")}
                </h3>
              </div>
              <button type="button" className="sf-btn min-h-[36px] px-3 text-[12px]" onClick={() => setDetail(null)}>
                {tt("关闭")}
              </button>
            </div>

            {detail.kind === "theme" && detailTheme ? (
              <div className="mt-3 space-y-3">
                <span className="sf-ai-preview-badge">{tt("官方主题预览，尚未上链")}</span>
                <p className="text-[13px] leading-relaxed text-text">{tt(detailTheme.compositionKey)}</p>
                <p className="text-[12.5px] text-muted">{tt(detailTheme.weightRuleKey)}</p>
                <p className="text-[12px] text-dim">{tt("成分")}：{detailTheme.symbols.join(" · ")}</p>
                <div className="flex flex-wrap items-baseline gap-2">
                  <span className="text-[12px] text-dim">{tt("加权 24h")}</span>
                  {(() => {
                    const ch = weightedChange24h(buildThemeBasket(detailTheme.id), changeMap);
                    return (
                      <span className={clsx("text-[15px] font-semibold tabular-nums", ch == null ? "sf-ai-px-muted" : ch >= 0 ? "sf-ai-px-up" : "sf-ai-px-down")}>
                        {prices.loading && !prices.bySymbol.size ? "…" : ch == null ? "—" : formatPct(ch)}
                      </span>
                    );
                  })()}
                </div>
                <ul className="space-y-2">
                  {buildThemeBasket(detailTheme.id).map((leg) => (
                    <li key={leg.symbol} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-white/8 px-3 py-2">
                      <span className="font-semibold text-text">
                        {leg.symbol} · {(leg.weightBps / 100).toFixed(2)}%
                      </span>
                      {priceCell(leg.symbol)}
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  className="sf-btn sf-btn-primary min-h-[44px] w-full text-[13px] font-semibold"
                  onClick={() => {
                    onChip(detailTheme.id, detailTheme.labelKey);
                    setDetail(null);
                    setMode("create");
                  }}
                >
                  {tt("用此主题开组")}
                </button>
              </div>
            ) : null}

            {detail.kind === "chain" && detailChain ? (
              <div className="mt-3 space-y-3">
                <p className="text-[12.5px] text-muted">
                  {tt("链上 · #{0}", [String(detailChain.id)])}
                  {" · "}
                  {tt("发布者 {0}", [shortAddress(detailChain.publisher)])}
                </p>
                <p className="text-[13px] text-text">{tt("主题")}：{tt(detailChain.themeLabel || detailChain.themeId)}</p>
                {(() => {
                  const legsD = detailChain.legs
                    .map((l) => {
                      if (!l.symbol) return null;
                      const opt = options.find((o) => o.symbol === l.symbol);
                      return {
                        symbol: l.symbol,
                        weightBps: l.bps,
                        shallowDepth: Boolean(opt?.shallowDepth),
                        name: opt?.name ?? l.symbol,
                      };
                    })
                    .filter(Boolean) as AiBasketLeg[];
                  const ch = weightedChange24h(legsD, changeMap);
                  const exp = explainBasket({
                    themeId: (detailChain.themeId as AiThemeId) || "custom",
                    legs: legsD,
                    source: "fork",
                  });
                  return (
                    <>
                      <div className="rounded-[12px] border border-white/8 bg-black/20 px-3 py-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("组篮理由（规则可解释）")}</div>
                        <p className="mt-1 text-[13px] text-text">{tt(exp.thesisKey)}</p>
                        <p className="mt-1 text-[12px] text-muted">{tt(exp.weightKey)}</p>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[12px] text-dim">{tt("加权 24h")}</span>
                        <span className={clsx("text-[15px] font-semibold tabular-nums", ch == null ? "sf-ai-px-muted" : ch >= 0 ? "sf-ai-px-up" : "sf-ai-px-down")}>
                          {prices.loading && !prices.bySymbol.size ? "…" : ch == null ? "—" : formatPct(ch)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {legsD.map((leg) => (
                          <li key={leg.symbol} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-white/8 px-3 py-2">
                            <span className="font-semibold text-text">
                              {leg.symbol} · {(leg.weightBps / 100).toFixed(2)}%
                            </span>
                            {priceCell(leg.symbol)}
                          </li>
                        ))}
                      </ul>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <button type="button" className="sf-btn sf-btn-primary min-h-[44px] text-[13px] font-semibold" onClick={() => { loadChainRecipe(detailChain); setDetail(null); }}>
                          {tt("复制为草稿")}
                        </button>
                        <button type="button" className="sf-btn min-h-[44px] text-[13px]" onClick={() => void copyText(`${window.location.origin}/ai/basket?cid=${detailChain.id}`, tt("已复制分享链接"))}>
                          {tt("分享")}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : null}

            {detail.kind === "local" && detailLocal ? (
              <div className="mt-3 space-y-3">
                <p className="text-[12.5px] text-muted">
                  {detailLocal.source === "chain" ? tt("链上") : tt("本机配方")}
                  {" · "}
                  {tt("发布者 {0}", [shortAddress(detailLocal.address)])}
                </p>
                {(() => {
                  const legsD = detailLocal.legs.map((l) => {
                    const opt = options.find((o) => o.symbol === l.symbol);
                    return {
                      symbol: l.symbol,
                      weightBps: l.weightBps,
                      shallowDepth: Boolean(opt?.shallowDepth),
                      name: opt?.name ?? l.symbol,
                    };
                  });
                  const ch = weightedChange24h(legsD, changeMap);
                  const exp = explainBasket({ themeId: detailLocal.themeId, legs: legsD, source: "fork" });
                  return (
                    <>
                      <div className="rounded-[12px] border border-white/8 bg-black/20 px-3 py-2.5">
                        <div className="text-[11px] font-semibold uppercase tracking-wide text-dim">{tt("组篮理由（规则可解释）")}</div>
                        <p className="mt-1 text-[13px] text-text">{tt(exp.thesisKey)}</p>
                        <p className="mt-1 text-[12px] text-muted">{tt(exp.weightKey)}</p>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className="text-[12px] text-dim">{tt("加权 24h")}</span>
                        <span className={clsx("text-[15px] font-semibold tabular-nums", ch == null ? "sf-ai-px-muted" : ch >= 0 ? "sf-ai-px-up" : "sf-ai-px-down")}>
                          {prices.loading && !prices.bySymbol.size ? "…" : ch == null ? "—" : formatPct(ch)}
                        </span>
                      </div>
                      <ul className="space-y-2">
                        {legsD.map((leg) => (
                          <li key={leg.symbol} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] border border-white/8 px-3 py-2">
                            <span className="font-semibold text-text">
                              {leg.symbol} · {(leg.weightBps / 100).toFixed(2)}%
                            </span>
                            {priceCell(leg.symbol)}
                          </li>
                        ))}
                      </ul>
                      <div className="grid gap-2 sm:grid-cols-2">
                        <button type="button" className="sf-btn sf-btn-primary min-h-[44px] text-[13px] font-semibold" onClick={() => { loadRecipe(detailLocal); setDetail(null); }}>
                          {tt("复制为草稿")}
                        </button>
                        <button
                          type="button"
                          className="sf-btn min-h-[44px] text-[13px]"
                          onClick={() => {
                            const encoded = encodeShareRecipe({
                              themeId: detailLocal.themeId,
                              themeLabel: detailLocal.themeLabel,
                              legs: detailLocal.legs,
                            });
                            void copyText(buildShareUrl(window.location.origin, encoded), tt("已复制分享链接"));
                          }}
                        >
                          {tt("分享")}
                        </button>
                      </div>
                    </>
                  );
                })()}
              </div>
            ) : null}
          </div>
        </div>
      ) : null}

      <p className="text-center text-[12.5px] leading-relaxed text-dim">
        {tt("仅使用已核验的官方 bStocks。建议可改、可弃。不是投资建议，不承诺收益；地区限制请自行遵守。")}
        {" · "}
        <Link href="/docs" className="text-accent hover:underline">
          {tt("查看 Docs")}
        </Link>
        {" · "}
        <Link href="/trade" className="text-accent hover:underline">
          {tt("前往交易")}
        </Link>
        {THEME_BASKET_REGISTRY_READY ? (
          <>
            {" · "}
            <span className="font-mono text-[11px] text-white/35">
              {THEME_BASKET_REGISTRY_ADDRESS.slice(0, 6)}…{THEME_BASKET_REGISTRY_ADDRESS.slice(-4)}
            </span>
          </>
        ) : null}
      </p>
    </div>
  );
}
