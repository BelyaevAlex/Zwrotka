## Context

`stores.chain` exists since `import-bottle-machines-osm` but stops at the database. The app's `BrandMark` always renders "żabka". OSM spells chains inconsistently (e.g. "Lidl" and "Lidl sp. z o.o").

## Decisions

- **Text marks, not logos (option A).** A chain mark is a tile in an approximate brand colour with the chain name set in the app font. This identifies the shop (nominative use) without copying logo artwork or suggesting partnerships. Real logos would need permission from each chain.
- **Normalise once, in the domain.** `chainKey(raw)` lowercases, strips Polish diacritics, company suffixes (`sp. z o.o.`, `S.A.`, `Polska`) and punctuation, and maps known aliases. Unknown non-empty names keep a slug key so they still render as text; empty → `null`.
- **Styling table lives in the app** (`chainStyles`): ~10 known chains with label and colours; any other chain gets a neutral tile with its name; `null` gets the bottle icon and "Butelkomat".
- **Contract fields are optional** (`chain`, `chainKey` may be absent or null), so older clients and caches keep working.
- **Map colours stay by status.** Marker circles keep encoding machine status; the chain appears in the selected-store pin and in lists.

## Risks / Trade-offs

- [Approximate brand colours are still trade dress] → Colours are muted and always paired with our own type; any chain can ask to be shown neutrally by removing its entry.
- [43 % of OSM machines have no chain] → They show the neutral "Butelkomat" mark; inferring the chain from a nearby OSM shop is possible later.
