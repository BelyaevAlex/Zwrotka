## 1. Details component

- [x] 1.1 Extract `StoreDetails` (data hook, body, header, actions) from `StoreScreen`; laptop card uses it
- [x] 1.2 Phones: `/store/:id` redirects to `/mapa?store=:id`

## 2. Phone map

- [x] 2.1 `?store=` opens the details in the sheet (list tap, marker tap, "najbliższy działający"); back returns to the list
- [x] 2.2 `StoreMap.onUserInteract` (user drag/zoom, empty tap) and locate button collapse the sheet

## 3. Bottom sheet

- [x] 3.1 Nested scrolling with touch events (pure gesture decision + sheet follows finger + snap on release)
- [x] 3.2 Tests: gesture decision, sheet raise on content swipe, map/sheet interaction, details in sheet
