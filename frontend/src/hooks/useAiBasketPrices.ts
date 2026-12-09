"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { TokenPrice } from "@/lib/dexscreener";

type PriceState = {
  loading: boolean;
  error: string | null;
  prices: TokenPrice[];
  asOf: string | null;
};

const EMPTY: PriceState = { loading: true, error: null, prices: [], asOf: null };

/**
 * Mainnet DexScreener-backed prices for AI Basket (not US cash equities).
 * Polls /api/price; never fabricates zeros while loading.
 */
export function useAiBasketPrices(pollMs = 45_000) {
  const [state, setState] = useState<PriceState>(EMPTY);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch("/api/price", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const json = (await res.json()) as { prices?: TokenPrice[] };
      const prices = Array.isArray(json.prices) ? json.prices : [];
      setState({
        loading: false,
        error: null,
        prices,
        asOf: prices.find((p) => p.asOf)?.asOf ?? new Date().toISOString(),
      });
    } catch (e) {
      setState((prev) => ({
        loading: false,
        error: e instanceof Error ? e.message : "price_failed",
        prices: prev.prices,
        asOf: prev.asOf,
      }));
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (cancelled) return;
      await refresh();
    };
    void run();
    const id = window.setInterval(() => void run(), pollMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [pollMs, refresh]);

  const bySymbol = useMemo(() => {
    const m = new Map<string, TokenPrice>();
    for (const p of state.prices) m.set(p.symbol.toUpperCase(), p);
    return m;
  }, [state.prices]);

  return {
    loading: state.loading,
    error: state.error,
    asOf: state.asOf,
    bySymbol,
    get: (symbol: string) => bySymbol.get(symbol.toUpperCase()) ?? null,
    refresh,
  };
}
