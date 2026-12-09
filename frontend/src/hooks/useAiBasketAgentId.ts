"use client";

import { useMemo } from "react";
import { isAddress, type Address } from "viem";
import { useReadContract } from "wagmi";
import { bsc } from "wagmi/chains";
import { erc721BalanceAbi, OFFICIAL_MAINNET_AGENT_ID } from "@/lib/agent-id";

export type AiAgentIdStatus = "idle" | "invalid" | "checking" | "pass" | "fail";

/**
 * Read-only Agent ID check for AI Basket publish gate.
 * Does not connect a wallet.
 */
export function useAiBasketAgentId(rawAddress: string): {
  status: AiAgentIdStatus;
  balance: bigint | null;
  normalized: Address | null;
} {
  const normalized = useMemo(() => {
    const t = rawAddress.trim();
    if (!t || !isAddress(t)) return null;
    return t as Address;
  }, [rawAddress]);

  const query = useReadContract({
    address: OFFICIAL_MAINNET_AGENT_ID as Address,
    abi: erc721BalanceAbi,
    functionName: "balanceOf",
    args: normalized ? [normalized] : undefined,
    chainId: bsc.id,
    query: {
      enabled: Boolean(normalized),
      refetchInterval: 15_000,
    },
  });

  if (!rawAddress.trim()) {
    return { status: "idle", balance: null, normalized: null };
  }
  if (!normalized) {
    return { status: "invalid", balance: null, normalized: null };
  }
  if (query.isLoading || (query.isFetching && query.data === undefined)) {
    return { status: "checking", balance: null, normalized };
  }
  if (query.isError) {
    return { status: "fail", balance: null, normalized };
  }
  const balance = typeof query.data === "bigint" ? query.data : null;
  if (balance === null) {
    return { status: "checking", balance: null, normalized };
  }
  return {
    status: balance > BigInt(0) ? "pass" : "fail",
    balance,
    normalized,
  };
}
