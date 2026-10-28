## Why

On phones, choosing a machine from the nearby list opens a separate page, so the user loses the map. The bottom sheet also ignores the map: touching the map or "locate me" leaves the sheet covering it, and scrolling the list never raises the sheet — it only moves by its small drag handle.

## What Changes

- Tapping a machine in the list or on the map no longer opens a page: the map flies to it and the bottom sheet switches to the machine's details (everything the store page shows), with a back button to the list. The selection lives in the URL (`/mapa?store=<id>`), so the system back gesture returns to the list and links can be shared.
- On phones `/store/:id` opens the map with the details sheet instead of a separate page (laptops keep the side card).
- Dragging, zooming or tapping an empty spot on the map, and the locate button, collapse the sheet to its minimum height.
- Nested scrolling: swiping the sheet's content up first raises the sheet, following the finger, to almost full screen; at full height the content scrolls; pulling down at the top of the content lowers the sheet.
- In its collapsed state the details sheet still shows the name, status and the "Prowadź" / "Zgłoś status" actions.

## Capabilities

### Modified Capabilities
- `store-map`: map/bottom-sheet interaction on phones (added requirement).

## Impact

- `apps/app`: new `components/StoreDetails.tsx` (extracted from `StoreScreen`), `screens/MapScreen.tsx`, `screens/StoreScreen.tsx`, `components/StoreMap.tsx` (map interaction callback), tests.
- `packages/ui-app`: `BottomSheet` nested scrolling (touch), with tests.
