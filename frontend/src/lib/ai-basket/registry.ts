/**
 * ThemeBasketRegistry — BSC mainnet light registry for AI basket recipes.
 * No custody / no asset transfer. Agent ID gated on-chain.
 */
import type { Address, Hex } from "viem";
import { encodeFunctionData, getAddress } from "viem";
import { getAsset, TRADABLE_ASSETS } from "@/lib/tokens";
export const THEME_BASKET_REGISTRY_ADDRESS: Address = getAddress(
  "0x23Fd34DCa386e19E9266C33Bc083D80d46a57070",
);

export const THEME_BASKET_REGISTRY_READY = true;

export const OFFICIAL_AGENT_ID_EXPECTED = getAddress(
  "0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F",
);

export const themeBasketRegistryAbi = [{"type":"constructor","inputs":[{"name":"agentId_","type":"address","internalType":"address"}],"stateMutability":"nonpayable"},{"type":"function","name":"agentId","inputs":[],"outputs":[{"name":"","type":"address","internalType":"contract IERC721"}],"stateMutability":"view"},{"type":"function","name":"getRecipe","inputs":[{"name":"id","type":"uint256","internalType":"uint256"}],"outputs":[{"name":"publisher","type":"address","internalType":"address"},{"name":"themeId","type":"string","internalType":"string"},{"name":"themeLabel","type":"string","internalType":"string"},{"name":"legs","type":"tuple[]","internalType":"struct ThemeBasketRegistry.Leg[]","components":[{"name":"token","type":"address","internalType":"address"},{"name":"bps","type":"uint16","internalType":"uint16"}]}],"stateMutability":"view"},{"type":"function","name":"publish","inputs":[{"name":"themeId","type":"string","internalType":"string"},{"name":"themeLabel","type":"string","internalType":"string"},{"name":"legs","type":"tuple[]","internalType":"struct ThemeBasketRegistry.Leg[]","components":[{"name":"token","type":"address","internalType":"address"},{"name":"bps","type":"uint16","internalType":"uint16"}]}],"outputs":[],"stateMutability":"nonpayable"},{"type":"function","name":"publisherCount","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},{"type":"function","name":"recipeCount","inputs":[],"outputs":[{"name":"","type":"uint256","internalType":"uint256"}],"stateMutability":"view"},{"type":"function","name":"recipesOf","inputs":[{"name":"publisher","type":"address","internalType":"address"}],"outputs":[{"name":"","type":"uint256[]","internalType":"uint256[]"}],"stateMutability":"view"},{"type":"event","name":"RecipePublished","inputs":[{"name":"id","type":"uint256","indexed":false,"internalType":"uint256"},{"name":"publisher","type":"address","indexed":true,"internalType":"address"},{"name":"themeId","type":"string","indexed":false,"internalType":"string"}],"anonymous":false},{"type":"error","name":"InvalidBpsSum","inputs":[]},{"type":"error","name":"InvalidLegsLength","inputs":[]},{"type":"error","name":"NoAgentId","inputs":[]},{"type":"error","name":"RecipeNotFound","inputs":[]},{"type":"error","name":"ZeroAgentId","inputs":[]},{"type":"error","name":"ZeroBps","inputs":[]},{"type":"error","name":"ZeroToken","inputs":[]}] as const;

export type RegistryLeg = { token: Address; bps: number };

export type PublishRecipeArgs = {
  themeId: string;
  themeLabel: string;
  /** UI legs as symbols + weightBps; converted to token addresses for publish. */
  symbols: string[];
  weightsBps: number[];
};

export type OnchainRecipe = {
  id: number;
  publisher: Address;
  themeId: string;
  themeLabel: string;
  legs: Array<{ token: Address; bps: number; symbol?: string }>;
};

const TOKEN_TO_SYMBOL = new Map<string, string>(
  TRADABLE_ASSETS.filter((a) => a.listed && a.mainnetToken).map((a) => [
    getAddress(a.mainnetToken).toLowerCase(),
    a.symbol,
  ]),
);

export function symbolForToken(token: string): string | undefined {
  try {
    return TOKEN_TO_SYMBOL.get(getAddress(token).toLowerCase());
  } catch {
    return undefined;
  }
}

export function legsFromSymbols(
  symbols: string[],
  weightsBps: number[],
): RegistryLeg[] {
  const out: RegistryLeg[] = [];
  for (let i = 0; i < symbols.length; i += 1) {
    const asset = getAsset(symbols[i]?.toUpperCase());
    if (!asset?.mainnetToken) continue;
    const bps = Math.round(Number(weightsBps[i] ?? 0));
    out.push({ token: getAddress(asset.mainnetToken), bps });
  }
  return out;
}

export function encodePublish(args: PublishRecipeArgs): Hex {
  const legs = legsFromSymbols(args.symbols, args.weightsBps);
  return encodeFunctionData({
    abi: themeBasketRegistryAbi as any,
    functionName: "publish",
    args: [args.themeId, args.themeLabel, legs],
  });
}

export function agiPublishInstruction(
  args: PublishRecipeArgs & { reasonLines?: string[]; impactLines?: string[] },
): string {
  const legs = legsFromSymbols(args.symbols, args.weightsBps);
  const legLines = legs.map((l, i) => `${args.symbols[i] ?? "?"} ${l.token} bps=${l.bps}`).join("\n");
  return [
    "StockFOMO ThemeBasketRegistry publish (Agent ID gated; not investment advice).",
    `Contract: ${THEME_BASKET_REGISTRY_ADDRESS} (BNB Smart Chain / Sourcify exact match).`,
    `Call publish(themeId=${JSON.stringify(args.themeId)}, themeLabel=${JSON.stringify(args.themeLabel)}, legs=[(token,bps),...]).`,
    "Legs:",
    legLines,
    ...(args.reasonLines?.length ? ["Reason summary:", ...args.reasonLines.map((x) => `- ${x}`)] : []),
    ...(args.impactLines?.length ? ["Impact summary:", ...args.impactLines.map((x) => `- ${x}`)] : []),
    "Please only prepare / verify the publish call. I must confirm myself in Agentic Wallet before any tx.",
    "Do not place trades. Do not bypass confirmation. Do not ask for seed phrases or third-party login QR.",
  ].join("\n");
}

/** Map custom errors / revert messages to user-facing English strings. */
export function mapRegistryRevert(raw: string): string {
  const s = raw || "";
  if (/NoAgentId/i.test(s)) return "No official Agent ID on this address; publish rejected.";
  if (/InvalidBpsSum/i.test(s)) return "Weights must sum to 100%; publish rejected.";
  if (/InvalidLegsLength/i.test(s)) return "Legs must be between 1 and 10; publish rejected.";
  if (/ZeroBps/i.test(s)) return "Each leg weight must be > 0; publish rejected.";
  if (/ZeroToken/i.test(s)) return "Invalid token address; publish rejected.";
  if (/RecipeNotFound/i.test(s)) return "Recipe not found on-chain.";
  if (/ZeroAgentId/i.test(s)) return "Registry Agent ID configuration error.";
  if (/user rejected|User rejected|denied/i.test(s)) return "Transaction cancelled in wallet.";
  return "On-chain publish failed. Please try again.";
}
