import type { Metadata } from "next";
import { Suspense } from "react";
import { AiBasketWorkspace } from "@/components/ai/AiBasketWorkspace";

export const metadata: Metadata = { title: "StockFOMO · AI Basket" };

export default function AiBasketPage() {
  return (
    <Suspense fallback={<div className="mx-auto max-w-[1100px] px-4 py-10 text-sm text-dim">Loading…</div>}>
      <AiBasketWorkspace />
    </Suspense>
  );
}
