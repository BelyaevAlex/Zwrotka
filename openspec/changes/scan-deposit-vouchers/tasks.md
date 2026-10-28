## 1. Pure logic (packages/domain)

- [x] 1.1 `barcode.ts`: Code 128 (sets B/C, FNC1 for GS1-128), Interleaved 2 of 5, EAN-13, EAN-8, UPC-A, GTIN check digits, and `encodeBarcode` with the Code 128 fallback
- [x] 1.2 `barcode.ts`: `barcodeSvg` — self-contained SVG with quiet zone, merged bar runs and human-readable text
- [x] 1.3 `vouchers.ts`: GS1 element-string parser (marker-gated, AI 11/13/15/17, 390n–393n, 21/255/8020/8110)
- [x] 1.4 `vouchers.ts`: declared numeric layouts with offsets, check digit and plausibility rules
- [x] 1.5 `vouchers.ts`: Polish receipt text parser (amount, "ważny do", container count)
- [x] 1.6 `vouchers.ts`: `deriveVoucher` source precedence, status derivation, calendar days to expiry
- [x] 1.7 `time.ts`: `warsawEndOfDay`, `warsawInstant`, `warsawDate`, `warsawDayDiff` (DST-correct)
- [x] 1.8 Unit tests for all of the above, including the Code 128 table invariants and published EAN check digits

## 2. Contract (packages/contracts)

- [x] 2.1 `vouchers` tag, six operations, `VoucherId` parameter
- [x] 2.2 `Voucher`, `VoucherBarcode`, `VoucherSummary`, `VoucherList`, `VoucherScanRequest`, `VoucherUpdate`, `VoucherStatus`, `VoucherSymbology`, `VoucherFactSource`

## 3. API module (apps/api)

- [x] 3.1 Migration `0500_vouchers.sql`: `vouchers` table, unique `(user_id, code)`, expiry and scan indexes
- [x] 3.2 `repository.ts`: owner-scoped SQL for find-by-code, insert, get, list, update, delete
- [x] 3.3 `layouts.ts`: strict startup validation of `VOUCHER_LAYOUTS` (slices inside the code, unique ids)
- [x] 3.4 `service.ts`: scan (idempotent per code), update, DTO with status/days/barcode, summary, ordering
- [x] 3.5 `routes.ts`: read routes (list, detail, `barcode.svg`) and write routes (scan, patch, delete), `no-store`, auth in `onRequest` so anonymous requests get 401 before validation
- [x] 3.6 Register the module and add `VOUCHER_*` configuration
- [x] 3.7 GDPR: vouchers in `/v1/me/export` and deleted on erasure
- [x] 3.8 Tests: 21 HTTP/contract tests against an in-memory repository plus an integration test for the SQL repository
- [x] 3.9 `.env.example` and `docker-compose.yml` documentation of the new configuration

## 4. Client (apps/app)

The Bony screens themselves came from the parallel change in `origin/main` (frames 06-08 of the
new indigo design: `/bony`, `/bony/nowy`, `/bony/:id`, a device-local library in localStorage with
a photo of each bon). This change only corrects the code shown at the till:

- [x] 4.1 `components/Barcode.tsx`: the till code as a real barcode, drawn from the encoders in
      `@bottlemap/domain` (Code 128 with FNC1, ITF, EAN-13/8, UPC-A) - a shop scanner reads 1D
      codes, so the QR the design draws would have to be typed in by hand
- [x] 4.2 `VoucherCard`/`VoucherDetail` use it instead of `QrCode`; the card keeps a white plate
      so the code scans in dark mode too. The desktop hand-off QR ("open Zwrotka on your phone")
      stays a QR - that one is scanned by a phone camera, not by a till.
- [x] 4.3 `receipt`, `barcode`, `scan` and `edit` added to the shared icon set

**The API below is not used by the app yet.** The library is on-device for now; these endpoints are
the server side for when bons have to survive a lost phone or sync across devices.

## 5. Later

- [ ] 5.1 Decide whether the library stays device-local or moves onto `/v1/vouchers`
- [ ] 5.2 Push reminder before a bon expires (new notification preference)
- [ ] 5.3 A layout for a real operator code, once a bon has been read (`VOUCHER_LAYOUTS`)
