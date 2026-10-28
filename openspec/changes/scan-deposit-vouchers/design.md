## Context

- A deposit refund in Poland is paid out as a printed voucher. The paper carries a barcode, an amount, a date and usually a container count; the format differs per operator (Tomra, Sielaff, Żabka's own) and none of them publishes it.
- The client is a PWA (change `switch-client-to-pwa`), so the camera is reachable through `getUserMedia` and the barcode can be decoded on the phone with `BarcodeDetector` (Chrome/Android natively, a WASM decoder as fallback on iOS). The phone therefore sends characters, not pixels.
- The API is a modular monolith: GETs are served by the read-api process, mutations by the write-api process, and a module owns its tables.
- The user asked explicitly for the expiry date to be read **without AI**.

## Goals / Non-Goals

**Goals:**
- Scan a bon once and never need the paper again: the stored code is re-rendered as a barcode that scans from the screen.
- Read the amount and the deadline when they can be read with certainty, and say when a value is only an estimate.
- Make "which bons expire soon" a question the API answers directly.
- Work offline at the till: everything the app needs to draw the barcode is in the response.

**Non-Goals:**
- Image processing on the server. The phone decodes; the API never receives a photo of a bon.
- OCR on the server. If the phone reads the printed text, it sends the text; the API only matches patterns in it.
- Guessing. A code we cannot read keeps its amount and date empty rather than inventing them.
- Points, redemption at Żabka, or any link to the rewards ledger. A bon is the user's own money.

## Decisions

### V1. The phone decodes, the server re-encodes
The request carries the decoded characters plus the symbology the scanner reported. The server stores them verbatim and re-encodes them for display.

*Why:* decoding in the browser is free (the platform API does it), works offline, and avoids uploading pictures of receipts. Re-encoding on the server keeps one implementation of the barcode tables and lets the app treat the barcode as data (`barcode.svg` in the response) rather than as a rendering problem.

*Alternative:* store the photo and crop the barcode region for display. Rejected: a photo of a crumpled bon scans badly at a till, and it would mean storing images of receipts.

### V2. Three parsers, in order of trust, each allowed to fail
1. **GS1 element strings** — a published standard. Gated on an explicit marker (the `]C1` symbology prefix, a group separator, or the bracketed form), so a bare run of digits is never mistaken for one. AI `17`/`15` give the expiry, `11`/`13` the production date, `390n`–`393n` the amount (with the decimal place encoded in the AI and the currency checked for PLN), `21`/`255`/`8020`/`8110` the serial.
2. **Declared numeric layouts** (`VOUCHER_LAYOUTS`) — offset/length slices with an optional check digit, validated at startup. Ships **empty**: inventing an operator's layout would mis-read real bons, and a wrong amount on screen is worse than no amount. One entry is added once a real bon has been read.
3. **Printed text** — Polish receipt wording ("ważny do", "termin ważności", "kwota", "suma", "szt."), matched with regexes.

Every extracted value passes a plausibility check (1 gr – 500 zł; a date no more than 400 days old and no more than 800 days out). A layout whose values are implausible does not apply at all, so a misconfigured layout degrades to "unknown", never to "wrong".

### V3. Estimated expiry is still an expiry
When nothing carries a date, the deadline becomes the scan date plus `VOUCHER_DEFAULT_VALIDITY_DAYS` (90) and `expiresAtSource` is `estimated`. The list is then still sorted by urgency and the app can show "ok. 90 dni (szacowane)" instead of nothing at all. The user can correct it with one `PATCH`, which flips the source to `manual`.

### V4. The printed text is parsed and discarded
`text` is an input, never a column. A receipt's full text is personal data we have no use for once the amount, the date and the count are out of it, so it is not stored, logged or exported.

### V5. Status is derived, not stored
`active` / `used` / `expired` follows from `used_at` and `expires_at` at read time, and `expiresInDays` is a **calendar**-day difference in Europe/Warsaw ("wygasa dziś" means today, not "in 0.4 days"). Nothing has to run on a schedule, and a voucher cannot be stale in the database.

A date-only deadline is stored as the last millisecond of that local day: a bon valid "do 31.12" works all day on the 31st.

### V6. Re-encode in the original symbology, fall back to Code 128
Code 128 (sets B and C with FNC1 for GS1), ITF, EAN-13, EAN-8 and UPC-A are encoded as themselves. When the scanned symbology cannot carry the value again — an odd digit count for ITF, a broken EAN check digit, a 2D code — the same characters are encoded as Code 128 and `barcode.symbology` reports what was actually drawn, because a till matches on the decoded characters. Padding an ITF code with a leading zero (the usual trick) is deliberately not done: it would change the code.

A value no 1D symbology can carry (a QR code with Polish text, say) is still stored, with `renderable: false`, and the app tells the user to use the paper bon.

### V7. Scanning twice is a no-op
`POST /v1/vouchers` is idempotent on `(user, code)` and answers `200` with the stored voucher instead of `201`. A barcode scanner fires repeatedly while the camera is on the bon, so the app would otherwise create duplicates; replaying the stored voucher also means a second scan cannot overwrite a correction the user made.

### V8. Barcodes are personal, so they are never cached
Every voucher response carries `Cache-Control: no-store`, and the SVG endpoint `private, no-store`. A voucher code is a bearer token for a few złoty: anyone who can read it can spend it.

## Risks / Trade-offs

- **No layout ships, so most codes have no amount at first.** Mitigated by the text parser and by the manual correction path; the first real bon gives us the layout.
- **The 90-day default can be wrong in both directions.** It is labelled `estimated` everywhere, and the real date wins as soon as anything carries one.
- **Re-encoding as Code 128 assumes the till matches on characters.** True for the deposit systems we know of, but a POS that filters on symbology would reject it; the paper bon remains the fallback and the response says which symbology was drawn.
- **The barcode tables are transcribed by hand.** The tests assert the structural invariants of Code 128 (11 modules per character, an even number of bar modules), the EAN parities and the published check digits of two reference codes, which is what catches a transcription slip.
