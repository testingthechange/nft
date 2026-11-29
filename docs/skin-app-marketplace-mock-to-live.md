# Skin App NFT slab marketplace — mock-to-live handoff

Current PR is an **isolated prototype**. Its in-memory data never creates a real listing, sends an email, accepts a buyer payment, initiates NFT transfer, or writes to Directus/Polygon. A real listing must not be accepted from the existing Skin App demo PIN or synthetic customer ID.

## Seller flow

1. Authenticated Skin App user selects an NFT slab they currently control. The backend independently verifies Polygon ownership, the AJINE customer-wallet binding, and whether the NFT is eligible for resale.
2. User checks **Yes, I want to post this card for sale**, provides proposed date/time and asking price. No checkbox is preselected.
3. Backend generates immutable listing request with server timestamp, NFT network/contract/token ID, slab reference, seller customer reference, requested date/time, price in integer cents, pricing rule version, and status **pending_email_confirmation**.
4. An email goes to the verified seller channel, with a single-use, expiring confirmation link. No public listing before confirmation.
5. On confirmed seller action:
   - Asking price **under $300**: direct seller arrangements for physical delivery and independently verified NFT transfer. This is not an automated transfer.
   - Asking **$300–$700 inclusive**: buyer-visible amount is **asking + $25**. The mock labels the $25 buyer service fee.
   - Asking **above $700**: buyer-visible total is **asking + AJINE commission**. The mock uses a **provisional 22%** rate from earlier business discussion. Sales team must review and approve before buyer search publication. Fee policy and tax/payment handling require sign-off.
6. For sales-assisted cases, backend records a private sales-team work item and audit trail. Seller identity, confirmation status, fee breakdown and review outcomes must not be exposed through public search.

## Buyer flow

A buyer searches only seller-confirmed and sales-approved listings. The result shows the NFT slab, listing identifier, asking price breakdown and final buyer-visible total. Buy/checkout, custody, payment, shipping, title transfer and dispute processes are **not implemented**.

## Proposed private backend records (not installed)

- Commerce_Listings: listing_id, nft_registry_id, seller_customer_id, slab_reference, asked_date, asked_time, ask_cents, surcharge_cents, buyer_total_cents, fee_rule_version, status, verified_owner_wallet, created_at, seller_confirmed_at, approved_at
- Seller_Listing_Confirmations: listing_id, destination_account_reference, single_use_token_hash, expires_at, confirmed_at, delivery_status
- Commerce_Sales_Review: listing_id, reason, queue_state, assigned_to, reviewer_notes, decision_at, decision_by
- Commerce_Transactions only after real purchase workflow is approved; do not create a paid transaction at listing request time

Existing AJINE Directus commerce collection names should be reconciled with their actual installed schema before implementation. No schema mutation is included in this PR.

## Safeguards

- Enforce all price calculations on server; never trust submitted buyer totals or browser-supplied seller identity.
- Validate that the seller still owns the Polygon NFT immediately before public listing and again before transfer.
- Handle concurrent listings, transfer/cancellation, refunds and fee version changes explicitly.
- Do not expose private sales-team queues, seller email, device scan events or ownership metadata to buyer search.
- Do not use NFC demo outcomes, demo PIN, or registry-only matches as proof of actual ownership.
- No changes to minting, burning, export, scan register or NFC hardware flows.
