## Decisions

- **One details component.** `StoreDetails` (data hook + body + actions) is extracted from `StoreScreen` and used by the phone sheet and the laptop card, so both always show the same information.
- **URL holds the selection.** `PhoneMap` reads `?store=`; opening pushes a history entry, closing goes back (or replaces when the page was opened directly). `/store/:id` on phones redirects to `/mapa?store=:id` (replace), so every existing link keeps working.
- **Map interaction callback.** `StoreMap` reports user-initiated `dragstart`/`zoomstart` (events with an `originalEvent`, not our own `flyTo`) and clicks that hit no store, via `onUserInteract`; the phone map collapses the sheet. Marker taps keep selecting.
- **Nested scrolling with touch events.** `BottomSheet` listens to `touchstart/move/end` on its content with a non-passive listener. A gesture is decided on the first 6 px: it drags the sheet when the sheet is below full height and the finger moves up, or when the content is scrolled to the top and the finger moves down; otherwise the browser scrolls natively. The sheet follows the finger and snaps on release with the existing velocity projection. The decision is a pure function for testing.
- **Details header is the drag area** and contains the back button, title, status line and actions, so the collapsed sheet (230 px) still shows them.

## Risks / Trade-offs

- [Once a drag has started at full height the content cannot take over in the same gesture] → The next swipe scrolls; same as most map apps.
- [Mouse users on narrow windows] → Handle drag and keyboard snapping still work; nested scrolling is touch only.
