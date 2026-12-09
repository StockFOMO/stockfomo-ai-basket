/**
 * Shared HTTP quote helper for basket impact preview.
 * Retries transient RPC/gateway failures and prefers server `detail` messages.
 * Does not place trades; sell raw amounts are supplied by the caller.
 */
import type { BasketQuoteResult, OrderSide } from "@/lib/slippage";

export type BasketQuoteRequestBody = {
  side: OrderSide;
  notionalUsd: number;
  slippageBps?: number;
  legs: Array<{ symbol: string; weightBps: number }>;
  recipient?: string;
  venue?: "chapel" | "mainnet";
  sellAmounts?: Array<{ symbol: string; amountIn: string }>;
};

export type BasketQuoteFailure = {
  ok: false;
  status: number;
  error: string;
  detail?: string;
};

export type BasketQuoteSuccess = {
  ok: true;
  quote: BasketQuoteResult;
};

const RETRYABLE = new Set([408, 425, 429, 500, 502, 503, 504]);

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function quoteErrorMessage(payload: {
  error?: string;
  detail?: string;
}, fallback = "Quote failed"): string {
  const detail = (payload.detail ?? "").trim();
  const error = (payload.error ?? "").trim();
  // Prefer detail: server puts concrete reasons (e.g. missing sell amounts) there.
  if (detail && detail !== "Quote failed") return detail;
  if (error) return error;
  if (detail) return detail;
  return fallback;
}

export async function fetchBasketQuote(
  body: BasketQuoteRequestBody,
  opts?: { signal?: AbortSignal; retries?: number },
): Promise<BasketQuoteSuccess | BasketQuoteFailure> {
  const retries = Math.max(0, opts?.retries ?? 3);
  let lastFailure: BasketQuoteFailure | null = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await fetch("/api/quote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: opts?.signal,
      });
      const data = (await res.json()) as BasketQuoteResult & {
        error?: string;
        detail?: string;
      };
      if (!res.ok) {
        const failure: BasketQuoteFailure = {
          ok: false,
          status: res.status,
          error: quoteErrorMessage(data),
          detail: data.detail,
        };
        lastFailure = failure;
        if (RETRYABLE.has(res.status) && attempt < retries) {
          await sleep(300 * (attempt + 1));
          continue;
        }
        return failure;
      }
      if (!data || !Array.isArray(data.legs)) {
        return { ok: false, status: res.status, error: "Incomplete quote response. Please retry." };
      }
      return { ok: true, quote: data };
    } catch (error) {
      if (opts?.signal?.aborted) {
        return { ok: false, status: 0, error: "Quote cancelled" };
      }
      const message = error instanceof Error ? error.message : "Quote failed";
      lastFailure = { ok: false, status: 0, error: message };
      if (attempt < retries) {
        await sleep(300 * (attempt + 1));
        continue;
      }
      return lastFailure;
    }
  }

  return lastFailure ?? { ok: false, status: 0, error: "Quote failed" };
}
