/**
 * Minimal quote types used by the AI Basket impact preview UI.
 * The full quote/slippage engine lives in the product trade desk (not this snapshot).
 */
export type OrderSide = "buy" | "sell";

export type BasketQuoteResult = {
  ok?: boolean;
  error?: string;
  legs?: Array<{
    symbol: string;
    amountIn?: string;
    amountOut?: string;
    impactBps?: number;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
};
