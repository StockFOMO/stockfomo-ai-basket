# Frontend source snapshot

These files are extracted from the live StockFOMO AI Basket feature.

## Included

- `/ai/basket` page entry
- `AiBasketWorkspace` + `AllocationRing`
- Theme definitions, registry ABI wiring, handoff to trade prefill
- Hooks: Agent ID gate, registry publish/list, price tape polling
- Slim public bStocks token catalog (token addresses only)

## Not a full app

This tree does **not** include wallet provider bootstrapping, global CSS, referral/predict modules, or the production `/api/price` and `/api/quote` route implementations.

To inspect or rebuild:

1. Drop `src/` into a Next.js App Router project (or map `@/` to `frontend/src`).
2. Wire `wagmi` + RainbowKit (or equivalent) providers.
3. Point quote/price fetches at your own read-only APIs, or use the UI without live quotes.
4. Trade handoff writes a sessionStorage payload and navigates to `/trade` — include a consumer there if you want end-to-end handoff.

See the repository root `README.md` for product scope and contract links.
