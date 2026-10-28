## Why

Every store in the app is labelled "żabka": the brand mark is hard-coded in the list, the store and report screens and the map pin. Since the catalog now includes return machines from all chains (OpenStreetMap: Biedronka, Lidl, Dino, Mój Recyklomat, …), users see wrong branding on most points.

## What Changes

- Expose the store's chain end to end: `chain` (display name) and `chainKey` (normalised id) on `StoreSummary` in the contract, read from `stores.chain` by the catalog read model.
- Add `chainKey()` to `packages/domain`, normalising brand/operator spellings ("Lidl sp. z o.o" → `lidl`, "Żabka Polska" → `zabka`).
- Replace the hard-coded "żabka" mark with a chain mark: a coloured tile with the chain's name in our own type (no logo artwork), and a neutral bottle icon labelled "Butelkomat" when the chain is unknown.
- The map pin, store row, store screen and report screen show the store's chain.
- Demo modes carry the chain (sample stores are Żabka; OSM mode uses the OSM brand/operator).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `store-map`: stores show the chain they belong to (added requirement).

## Impact

- `packages/domain` (chainKey), `packages/contracts` (StoreSummary.chain/chainKey, optional fields — non-breaking), `apps/api` catalog read model and summaries, `apps/app` (ChainMark replaces BrandMark, demo data).
- Trademarks: only chain names are shown as text; no third-party logos are used.
