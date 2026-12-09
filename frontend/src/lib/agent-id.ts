/**
 * Official Binance Wallet Agent ID (ERC-721) on BNB Smart Chain.
 * Used only as a publish-gate identity check for ThemeBasketRegistry.
 */
export const OFFICIAL_MAINNET_AGENT_ID =
  "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F" as const;

export const erc721BalanceAbi = [
  {
    type: "function",
    name: "balanceOf",
    stateMutability: "view",
    inputs: [{ name: "owner", type: "address" }],
    outputs: [{ name: "", type: "uint256" }],
  },
] as const;
