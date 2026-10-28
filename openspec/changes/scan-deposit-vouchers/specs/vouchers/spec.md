## ADDED Requirements

### Requirement: Storing a scanned voucher
`POST /v1/vouchers` SHALL accept the characters a phone decoded from a voucher barcode together with the symbology the scanner reported, and SHALL store them for the signed-in user exactly as decoded, apart from the whitespace and dashes a scanner inserts between digit groups. The response SHALL contain the stored voucher, including a barcode that can be scanned at a till.

#### Scenario: A code arrives from the camera
- **WHEN** the app posts `{ "code": "...", "symbology": "ITF" }`
- **THEN** the voucher is stored, `201` is returned, and the response carries its status, its deadline and a rendered barcode

#### Scenario: The same bon is scanned twice
- **WHEN** a code that is already stored for this user arrives again, with or without different values
- **THEN** the stored voucher is returned unchanged with `200`, and no second voucher is created

#### Scenario: The value cannot come from a barcode
- **WHEN** the code is blank or contains control characters other than the GS1 field separator
- **THEN** the request is rejected with `422` and code `UNSUPPORTED_CODE`

### Requirement: Reading the amount and the deadline without AI
The system SHALL derive the amount and the expiry date from, in decreasing order of precedence: values the user supplied in the request, the data carried by the code itself, the printed text the phone read, and finally an estimate from the scan date. Each returned value SHALL state which of those it came from. A value that is not plausible for a deposit refund (below 1 gr, above 500 zł, a date more than 400 days old or more than 800 days ahead) SHALL be discarded rather than returned.

A code SHALL be read as a GS1 element string only when it is marked as one (the `]C1` symbology prefix, a group separator, or the bracketed form), and a plain numeric code only when a configured layout matches its length, prefix and check digit and every value it extracts is plausible.

#### Scenario: GS1 code
- **WHEN** the code is `]C1` + `3902` `1250` + GS + `17` `261231`
- **THEN** the voucher is worth 1250 gr from source `barcode` and expires at the end of 31 December 2026, also from source `barcode`

#### Scenario: Printed text instead of data in the barcode
- **WHEN** the code carries nothing readable but the request includes the text "Kwota: 12,50 zl ... Ważny do 31.10.2026"
- **THEN** the amount and the deadline are taken from the text, both with source `text`, and the text itself is not stored

#### Scenario: Nothing carries a date
- **WHEN** neither the code nor the text gives a deadline
- **THEN** the deadline is the scan date plus the configured default validity and `expiresAtSource` is `estimated`

#### Scenario: A configured layout would extract an implausible value
- **WHEN** a layout matches the structure of the code but its amount field reads 9 999,99 zł
- **THEN** the layout does not apply and the voucher keeps no amount, instead of showing a wrong one

#### Scenario: The user corrects what was read
- **WHEN** the user sends an amount or a date, on the scan or later with `PATCH /v1/vouchers/{voucherId}`
- **THEN** that value is used and its source is `manual`

### Requirement: Showing the barcode again
The system SHALL re-encode a stored code as a 1D barcode and return it both as an SVG inside the single-voucher response and from `GET /v1/vouchers/{voucherId}/barcode.svg`. Code 128 (including GS1-128 with FNC1), Interleaved 2 of 5, EAN-13, EAN-8 and UPC-A SHALL be encoded in their own symbology; when the scanned symbology cannot carry the value again, the same characters SHALL be encoded as Code 128 and the response SHALL report the symbology that was actually drawn. The code SHALL NOT be altered to fit a symbology.

#### Scenario: A code that is not an even-length ITF value
- **WHEN** a code scanned as ITF has an odd number of digits
- **THEN** it is drawn as Code 128 with the same digits, and `barcode.symbology` is `CODE128`

#### Scenario: A code no 1D barcode can carry
- **WHEN** the stored code is a QR payload with characters Code 128 cannot encode
- **THEN** the voucher is still stored with `barcode.renderable: false`, and the SVG endpoint answers `409` with code `CODE_NOT_RENDERABLE`

### Requirement: A wallet sorted by urgency
`GET /v1/vouchers` SHALL return the user's vouchers with the ones expiring soonest first, used and expired ones last, together with a summary covering every voucher: how many are active, their total known value, how many expire soon, how many are used, how many have expired, and the next deadline. Expired vouchers SHALL be left out unless asked for. Each voucher SHALL carry its status, the whole local days left until it expires, and whether it expires soon.

#### Scenario: Default view
- **WHEN** the app requests the list without a filter
- **THEN** active and used vouchers are returned, the active ones ordered by deadline, and expired ones are omitted while still being counted in the summary

#### Scenario: Last day of validity
- **WHEN** a voucher's deadline is today
- **THEN** its status is `active`, `expiresInDays` is 0, and `expiringSoon` is true

#### Scenario: Status follows from the dates
- **WHEN** a voucher's deadline has passed, or the user marked it as used
- **THEN** its status is `expired` or `used` without any scheduled job having touched it

### Requirement: The voucher belongs to the user alone
Every voucher endpoint SHALL require a signed-in user and SHALL only ever read or change that user's own vouchers. Voucher responses SHALL NOT be cacheable. The GDPR export SHALL include the user's vouchers and erasure SHALL delete them.

#### Scenario: Another user's voucher id
- **WHEN** a user requests, changes or deletes a voucher id belonging to someone else
- **THEN** the API answers `404`, as if it did not exist

#### Scenario: Anonymous request
- **WHEN** a request carries no session
- **THEN** the API answers `401`, before validating the body

#### Scenario: Account erasure
- **WHEN** a user deletes their account
- **THEN** their vouchers are deleted, because a voucher code is only of use to the person holding the bon

### Requirement: Marking a bon as used
`PATCH /v1/vouchers/{voucherId}` SHALL mark a voucher as used or active again, and SHALL allow correcting its amount, its deadline, its container count and its note. `DELETE /v1/vouchers/{voucherId}` SHALL remove it.

#### Scenario: Redeemed at the till
- **WHEN** the user sends `{ "status": "used" }`
- **THEN** the voucher's status becomes `used`, it stops counting as active or expiring soon, and it keeps its code so it can be shown again if the till rejected it
