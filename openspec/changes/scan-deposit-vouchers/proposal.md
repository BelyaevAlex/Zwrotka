## Why

A butelkomat does not pay out money: it prints a paper voucher ("bon") with a barcode, and that paper has to be carried to a till before it expires. People lose them, forget them in a jacket, or find them a week after the deadline. BottleMap already knows where the machines are and whether they work — the natural next step is to hold the bons from those machines, show the barcode again at the till, and warn before one expires.

The phone does the scanning: `BarcodeDetector` (with a WASM fallback) decodes the barcode in the camera stream into characters. The backend's job is to store those characters, read what they mean, and hand back a barcode that scans from the screen.

## What Changes

- Add the `vouchers` module to `apps/api` with six endpoints: `GET/POST /v1/vouchers`, `GET/PATCH/DELETE /v1/vouchers/{voucherId}` and `GET /v1/vouchers/{voucherId}/barcode.svg`.
- Add the `vouchers` table (migration `0500`), owned by the module, with one voucher per `(user, code)`.
- Read the amount and the expiry date without AI, in this order of trust: what the user confirmed in the app, then the barcode itself (GS1 element strings, or a configured numeric layout), then the text the phone read off the paper, then an estimate from the scan date. Every value is returned with the source it came from, so the app can mark an estimate as one.
- Render a scannable barcode again from the stored characters: Code 128 (including GS1-128 with FNC1), Interleaved 2 of 5, EAN-13, EAN-8 and UPC-A, as an SVG that is also embedded in the single-voucher response so the app can show it offline at the till.
- Derive the status (`active` / `used` / `expired`) and `expiresInDays` from the dates at read time, so a voucher never needs sweeping and "expiring soon" cannot go stale.
- Extend the GDPR export and erasure in the `account` module to cover vouchers.

## Capabilities

### New Capabilities
- `vouchers`: scanning a deposit voucher, reading its amount and deadline, listing a wallet of bons with the ones expiring first, re-rendering the barcode, marking a bon as used.

### Modified Capabilities
_None._ The spec of `status-reporting`, `rewards` and the rest is untouched: vouchers are money the user already earned at the machine, not BottleMap points.

## Impact

- **Added code:** `apps/api/src/modules/vouchers/*`, `apps/api/src/db/migrations/0500_vouchers.sql`, `packages/domain/src/barcode.ts` and `packages/domain/src/vouchers.ts` (pure, 39 unit tests), `warsawEndOfDay`/`warsawDayDiff` in `packages/domain/src/time.ts`.
- **Contract:** new `vouchers` tag, six operations and the `Voucher*` schemas in `packages/contracts/openapi.yaml`.
- **Config:** `VOUCHER_LAYOUTS`, `VOUCHER_DEFAULT_VALIDITY_DAYS`, `VOUCHER_EXPIRING_SOON_DAYS` (all with defaults that need no setup).
- **Dependencies:** none. The barcode encoders are written in the domain package because every library we would otherwise pull in is heavier than the three tables it needs.
- **Not in this change:** the app screens (camera, wallet, barcode at the till) and push reminders before a bon expires. The data the app needs for both is already in the contract.
