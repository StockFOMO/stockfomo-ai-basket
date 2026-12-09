"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAccount, usePublicClient, useWriteContract, useWaitForTransactionReceipt } from "wagmi";
import { bsc } from "wagmi/chains";
import type { Address } from "viem";
import {
  THEME_BASKET_REGISTRY_ADDRESS,
  THEME_BASKET_REGISTRY_READY,
  themeBasketRegistryAbi,
  legsFromSymbols,
  mapRegistryRevert,
  symbolForToken,
  agiPublishInstruction,
  type OnchainRecipe,
  type PublishRecipeArgs,
} from "@/lib/ai-basket/registry";

export type RegistryPublishState = "idle" | "unavailable" | "writing" | "confirming" | "success" | "error";

export function useThemeBasketRegistry() {
  const { address, isConnected } = useAccount();
  const publicClient = usePublicClient({ chainId: bsc.id });
  const { writeContractAsync, data: txHash, error: writeError, reset, isPending } = useWriteContract();
  const wait = useWaitForTransactionReceipt({
    hash: txHash,
    chainId: bsc.id,
    query: { enabled: Boolean(txHash) },
  });
  const [localError, setLocalError] = useState<string | null>(null);
  const [chainRecipes, setChainRecipes] = useState<OnchainRecipe[]>([]);
  const [recipeCount, setRecipeCount] = useState<number | null>(null);
  const [loadingList, setLoadingList] = useState(false);

  const state: RegistryPublishState = useMemo(() => {
    if (!THEME_BASKET_REGISTRY_READY) return "unavailable";
    if (wait.isSuccess) return "success";
    if (isPending) return "writing";
    if (wait.isLoading || wait.isFetching) return "confirming";
    if (writeError || localError) return "error";
    return "idle";
  }, [wait.isSuccess, wait.isLoading, wait.isFetching, writeError, localError, isPending]);

  const refreshRecipes = useCallback(async () => {
    if (!publicClient || !THEME_BASKET_REGISTRY_READY) return;
    setLoadingList(true);
    try {
      const count = (await publicClient.readContract({
        address: THEME_BASKET_REGISTRY_ADDRESS,
        abi: themeBasketRegistryAbi as any,
        functionName: "recipeCount",
      })) as bigint;
      const n = Number(count);
      setRecipeCount(n);
      const out: OnchainRecipe[] = [];
      const max = Math.min(n, 40);
      // newest first
      for (let i = n - 1; i >= 0 && out.length < max; i -= 1) {
        try {
          const raw = (await publicClient.readContract({
            address: THEME_BASKET_REGISTRY_ADDRESS,
            abi: themeBasketRegistryAbi as any,
            functionName: "getRecipe",
            args: [BigInt(i)],
          })) as readonly [Address, string, string, readonly { token: Address; bps: number }[]];
          const [publisher, themeId, themeLabel, legs] = raw;
          out.push({
            id: i,
            publisher,
            themeId,
            themeLabel,
            legs: legs.map((l) => ({
              token: l.token,
              bps: Number(l.bps),
              symbol: symbolForToken(l.token),
            })),
          });
        } catch {
          /* skip bad id */
        }
      }
      setChainRecipes(out);
    } catch {
      setChainRecipes([]);
    } finally {
      setLoadingList(false);
    }
  }, [publicClient]);

  useEffect(() => {
    void refreshRecipes();
  }, [refreshRecipes]);

  useEffect(() => {
    if (wait.isSuccess) void refreshRecipes();
  }, [wait.isSuccess, refreshRecipes]);

  const publish = useCallback(
    async (args: PublishRecipeArgs) => {
      setLocalError(null);
      reset();
      const legs = legsFromSymbols(args.symbols, args.weightsBps);
      if (legs.length === 0) {
        setLocalError(mapRegistryRevert("ZeroToken"));
        return null;
      }
      try {
        const hash = await writeContractAsync({
          address: THEME_BASKET_REGISTRY_ADDRESS,
          abi: themeBasketRegistryAbi as any,
          functionName: "publish",
          args: [args.themeId, args.themeLabel, legs],
          chainId: bsc.id,
        });
        return hash;
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        setLocalError(mapRegistryRevert(msg));
        return null;
      }
    },
    [reset, writeContractAsync],
  );

  return {
    ready: THEME_BASKET_REGISTRY_READY,
    address: THEME_BASKET_REGISTRY_ADDRESS,
    isConnected,
    wallet: address ?? null,
    state,
    txHash: txHash ?? null,
    error: localError || (writeError ? mapRegistryRevert(writeError.message) : null),
    publish,
    agiInstruction: agiPublishInstruction,
    chainRecipes,
    recipeCount,
    loadingList,
    refreshRecipes,
  };
}
