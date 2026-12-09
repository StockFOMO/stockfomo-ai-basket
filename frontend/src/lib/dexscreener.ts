/**
 * Price row shape used by AI Basket tape.
 * Live product fetches DexScreener-backed data via the app `/api/price` route
 * (not included in this partial snapshot).
 */
export type TokenPrice = {
  symbol: string;
  priceUsd: number | null;
  change24h: number | null;
  asOf?: string;
  liquidityUsd?: number | null;
};
