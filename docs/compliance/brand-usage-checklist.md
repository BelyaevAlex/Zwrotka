# Żabka partnership: brand usage and data clauses checklist

Status: **draft for the partnership agreement negotiation**. Source: OpenSpec change
`bottlemap-platform-foundation` (proposal "Legal and privacy", design D5 assumptions A5–A7, Open Questions).

Until the items below are answered in writing, BottleMap products follow the **conservative defaults** in §4.

## 1. Trademarks and logos

| #   | Question for Żabka                                                                                                                        | Answer | Owner |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----- |
| B1  | May we use the word marks "Żabka" and "Żappka" in the app, the website, store listings (App Store / Google Play) and the public API docs? |        |       |
| B2  | May we use the Żabka logo? Where: map markers, store detail screen, website, marketing, app icon (no)?                                    |        |       |
| B3  | Are there brand guidelines (colours, clear space, minimum size, dark-mode variants)? Please provide asset files and the guideline PDF.    |        |       |
| B4  | Our accent colour is a green close to Żabka's. Is that acceptable, or must it be visibly different to avoid confusion?                    |        |       |
| B5  | Does the app name "BottleMap" (or any future name) need co-branding approval? May we say "for Żabka butelkomaty" in the store listing?    |        |       |
| B6  | May we publicly mention the partnership? Exact approved wording ("we współpracy z Żabka", "oficjalny partner", other)?                    |        |       |
| B7  | Approval process for marketing materials: who approves, turnaround time, is pre-approval needed per campaign?                             |        |       |
| B8  | May we use store photos / store names / store numbers from Żabka data in the UI and API?                                                  |        |       |
| B9  | Search and ads: may we bid on "Żabka" / "butelkomat Żabka" keywords? ASO keywords in store listings?                                      |        |       |
| B10 | What happens to brand usage when the agreement ends (removal deadline, sell-off of materials)?                                            |        |       |
| B11 | Who handles user complaints about machines (we forward, Żabka answers)? May we show a Żabka support contact?                              |        |       |

## 2. Data clauses (assumptions A5–A7)

### A5 — Żappka account linking and żappsy crediting

- [ ] Is account linking offered (OAuth or similar)? Scopes, token lifetime, refresh, revocation endpoint.
- [ ] Which personal data do we receive from Żappka (ideally only an opaque account id and link status)?
- [ ] Crediting żappsy: idempotency key support, limits per user/day, reversal process, reconciliation reports.
- [ ] Who is controller for the linked data? Joint-controller arrangement (Art. 26 GDPR) or processor agreement?
- [ ] Unlinking and account deletion: must we call a Żabka endpoint when the user deletes the BottleMap account?
- [ ] Fallback if not offered: internal points + Żabka-issued coupon codes. Who supplies codes, format, expiry,
      fraud handling, cost settlement?

### A6 — Redistribution of Żabka-derived data

- [ ] May we show Żabka-derived machine status in our own app? (expected yes)
- [ ] May we redistribute **derived** status (fused status, confidence, prediction) through the **public API**
      and webhooks to third parties? Free tier, partner tier, commercial use?
- [ ] May we redistribute **raw** telemetry (fill level `fillPct`, error codes, emptied events)? To whom?
- [ ] Attribution requirement for Żabka-sourced data in API responses / docs?
- [ ] May we publish aggregated statistics (e.g. city-level availability, research datasets)?
- [ ] Data retention limits for Żabka data on our side; deletion when the agreement ends.
- [ ] Technical note: every Żabka-derived field carries a `source` classification, and
      `REDISTRIBUTION_POLICY` (config, no code change) controls what the public API returns. Default today:
      `{"fillPct": false}`.

### A7 — Feeding breakdown reports back to Żabka

- [ ] Does Żabka want breakdown/full reports? Which fields (store id, machine id, status, confidence, time,
      photo?) — we propose **machine-level data only, no user identifiers**.
- [ ] Transport: our signed webhook (HMAC-SHA256) to a Żabka endpoint, or a Żabka API call through the adapter?
- [ ] Thresholds: we propose forwarding when BROKEN confidence ≥ 0.8. Rate/volume limits on Żabka's side?
- [ ] Liability: reports are crowdsourced and probabilistic; Żabka must not treat them as verified.
- [ ] Will Żabka send back "repaired / emptied" confirmations (improves status and prediction)?

### General data terms

- [ ] API access (A1–A4): documentation, sandbox, quotas (≥ 1 req/s), OAuth2 client credentials, IP allow-list
      (our static egress IP from `infra/`), SLA and incident contact.
- [ ] Controller/processor roles for each flow; DPA or data-sharing agreement; Polish law, EU hosting.
- [ ] Confidentiality: which parts of the API documentation are confidential; may our public API docs mention
      that data comes from Żabka?
- [ ] Security requirements imposed on us (pen test, ISO 27001, incident notification time).

## 3. Disclaimer text

Current placeholder in `apps/web` (`FOOTER_DISCLAIMER`) and to be reused in the app's "O aplikacji" screen:

> Żabka i Żappka są znakami towarowymi ich właścicieli. Nazw użyto wyłącznie w celu wskazania, gdzie znajdują
> się butelkomaty. Statusy i prognozy mają charakter orientacyjny.

Variants to choose from after B6 is answered:

- **Partnership may be mentioned** (wording to be approved by Żabka):
  > BottleMap działa we współpracy z Żabka Polska. Żabka i Żappka są znakami towarowymi Żabka Polska sp. z o.o.
  > Statusy butelkomatów łączą dane partnera ze zgłoszeniami użytkowników i mają charakter orientacyjny.
- **Partnership confidential or not yet announced**: keep the current placeholder. Do not use "oficjalny",
  "we współpracy", "partner" or the logo.

Public API terms should add: "Data derived from partner sources is provided as is, may be incomplete, and may
only be redistributed under the BottleMap API terms."

## 4. Conservative defaults until answers arrive

- No Żabka logo or brand assets anywhere (website, app, map markers, store listing). Map markers use the
  BottleMap pin.
- Word mark "Żabka" only descriptively ("butelkomaty w sklepach Żabka").
- No claims of partnership, endorsement or "official" status.
- Public API exposes crowdsourced and derived status; `fillPct` and other raw telemetry excluded (A6 default).
- Partner forwarding (A7) disabled (`PARTNER_FORWARDING=false`).
- Żappka linking (A5) hidden; rewards via coupon codes or internal points only.
- The fixed mockup copy uses "Jak działa butelkomat?" (not "paczkomat").
