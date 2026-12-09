# StockFOMO AI Basket

**Rule-based theme baskets for official bStocks on BNB Chain: Agent ID holders confirm and publish recipes on-chain; anyone can browse, fork, preview impact, and hand off a trade prefill — without auto-trading or yield promises.**

Public demo: [https://stockfomo.trade/ai/basket](https://stockfomo.trade/ai/basket)

This repository is a **partial, English-documented open-source snapshot** of the AI Basket / `ThemeBasketRegistry` flow. It is **not** a dump of the entire StockFOMO product and is **not** claimed to be a one-command runnable monorepo.

---

## What it is

StockFOMO AI Basket is a web workspace for composing **editable theme baskets** from the **official bStocks** set on BNB Smart Chain:

1. **Browse** on-chain recipes when any exist; otherwise show **official theme previews** clearly labeled as not on-chain.
2. **Compose** a theme with rule-based constituents and editable weights (equal-weight default).
3. **Preview impact** via a quote handoff (read-only HTTP in the live product).
4. **Enter trade & prefill** — the website does **not** place the swap; the user must confirm in their own wallet.
5. **Publish** a recipe on-chain if the connected address holds an official **Agent ID** NFT; others can **fork** into a draft and publish under their own Agent ID.

Baskets are rule-themed selections among official underlyings. This is **not** investment advice and makes **no return / yield promises**.

---

## Agent ID + on-chain publish

| Item | Value |
|------|-------|
| ThemeBasketRegistry (BSC) | `0x23Fd34DCa386e19E9266C33Bc083D80d46a57070` |
| Official Agent ID (ERC-721) | `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` |
| Sourcify exact match | [full_match /56 /0x23Fd…](https://repo.sourcify.dev/contracts/full_match/56/0x23Fd34DCa386e19E9266C33Bc083D80d46a57070/) |
| BscScan address | [0x23Fd…](https://bscscan.com/address/0x23Fd34DCa386e19E9266C33Bc083D80d46a57070) |

**Publish flow**

1. Connect a wallet that holds Agent ID (`balanceOf > 0`).
2. Compose legs (1–10 tokens, each `bps > 0`, sum `bps == 10000`).
3. Confirm `publish(themeId, themeLabel, legs)` in the wallet.
4. Anyone can call `getRecipe(id)` / `recipeCount()`; fork creates a **new** append-only recipe under the new publisher.

The registry **only registers recipes**. It does **not** custody funds, does **not** place trades, and does **not** charge a fee. See [`contracts/NOTES.md`](./contracts/NOTES.md).

**Verification honesty:** this repo documents Sourcify **exact match**. It does **not** claim a BscScan “Verified” badge.

---

## Repository layout

```text
contracts/          ThemeBasketRegistry.sol, ABI, deployment notes
frontend/src/       Partial Next.js App Router sources for /ai/basket
LICENSE             MIT
```

### Frontend highlights

| Path | Role |
|------|------|
| `frontend/src/app/ai/basket/page.tsx` | Route entry |
| `frontend/src/components/ai/AiBasketWorkspace.tsx` | Browse / compose / publish / handoff UI |
| `frontend/src/components/ai/AllocationRing.tsx` | Allocation visualization |
| `frontend/src/lib/ai-basket/themes.ts` | Rule-based theme definitions |
| `frontend/src/lib/ai-basket/registry.ts` | Registry address, ABI wiring, publish encode |
| `frontend/src/lib/ai-basket/handoff.ts` | Trade-page prefill + share helpers |
| `frontend/src/hooks/useThemeBasketRegistry.ts` | `publish` / `getRecipe` / `recipeCount` |
| `frontend/src/hooks/useAiBasketAgentId.ts` | Read-only Agent ID gate |
| `frontend/src/lib/tokens.ts` | Public official bStock token addresses |

See [`frontend/README.md`](./frontend/README.md) for how to inspect or rebuild.

---

## How to inspect the included code

**Contract**

```bash
# Read Solidity + ABI in ./contracts
# Optional: compile in your own Foundry project with OpenZeppelin IERC721
# Solidity 0.8.39, optimizer 200, via_ir, evm cancun (as deployed)
```

**Frontend snapshot**

```bash
cd frontend
# This package.json lists peerDependencies only — install inside a Next.js app.
# Map path alias "@/*" -> "src/*", then open the files under src/ for review.
```

Live product wiring (wallet providers, CSS, `/api/price`, `/api/quote`, `/trade` consumer) is **outside** this snapshot on purpose.

---

## Honest limitations

- **No auto-trading** — the site never signs or sends trades for you.
- **No yield / return promises.**
- **On-chain recipe library may be empty** (`recipeCount` can be `0`); official theme cards are previews, not fake published recipes.
- **Does not claim a BscScan Verified badge** — use Sourcify / check BscScan yourself.
- **Partial source** — invite/referral internals, prediction market, paper trading, marketing site, and deployment secrets are intentionally excluded.
- UI i18n source strings in the workspace may still include non-English keys from the live product; documentation and repo-facing text here are English.

---

## License

MIT — see [`LICENSE`](./LICENSE).
