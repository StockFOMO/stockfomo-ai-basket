# ThemeBasketRegistry — contract notes

## What it does

`ThemeBasketRegistry` is an append-only **recipe library** on BNB Smart Chain (chainId 56).

- `publish(themeId, themeLabel, legs[])` — Agent ID holders confirm a wallet transaction to append a recipe.
- `getRecipe(id)` — read publisher, theme fields, and legs `(token, bps)`.
- `recipeCount()` — total recipes (0-indexed ids).
- `recipesOf(publisher)` / `publisherCount` — optional indexing helpers.
- Event: `RecipePublished(id, publisher, themeId)`.

## What it does **not** do

- Does **not** custody funds or hold user tokens.
- Does **not** place trades or swap tokens.
- Does **not** charge a fee.
- Has **no** withdraw, upgrade/proxy, Ownable admin, or edit/delete path for recipes.

Publish eligibility: `agentId.balanceOf(msg.sender) > 0` on the immutable official Agent ID ERC-721.

## Mainnet addresses (public)

| Role | Address |
|------|---------|
| ThemeBasketRegistry | `0x23Fd34DCa386e19E9266C33Bc083D80d46a57070` |
| Official Agent ID (ERC-721) | `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F` |

## Open source / verification (honest)

- Sourcify **exact match**: https://repo.sourcify.dev/contracts/full_match/56/0x23Fd34DCa386e19E9266C33Bc083D80d46a57070/
- BscScan address page: https://bscscan.com/address/0x23Fd34DCa386e19E9266C33Bc083D80d46a57070
- This snapshot does **not** claim a BscScan “Verified” badge. Check BscScan at the time you care about that status.

## Build (optional)

This folder ships Solidity source + ABI only. To compile in a Foundry project:

```text
pragma solidity 0.8.39;
import OpenZeppelin IERC721;
optimizer 200 runs, via_ir, evm cancun (as deployed)
```

Constructor arg: official Agent ID `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`.
