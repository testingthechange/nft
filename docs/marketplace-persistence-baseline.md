# Marketplace persistence baseline (not yet live)
This change adds private database tables and server-only persistence primitives for authenticated NFT listings, buyer bids, and email notifications.

## Install
Migration: `sql/marketplace-private-listings-offers-outbox.sql`.
Apply manually **only** after confirming the connection targets `ajine_nft_postgres`. The SQL contains no demo data and must not be installed on the commercial Directus database.

## What is safe
- No public API endpoints; no client-side access to private database tables; no automatic send.
- Listing requires server-provided recent Polygon ownership verification. The caller is responsible for verifying wallet/customer mapping and actual ownership; a browser must never supply this record.
- A seller can have only one open listing per chain, contract and token; prices are recalculated server-side.
- $300–$699.99: $25 fee; $700+: provisional 22% + private sales review; under $300: $0.
- Offer can only target an active listing; persisted outbox event is created in the same transaction.
- No email addresses are taken from the buyer/seller inputs. Resolve verified account email and send by controlled outbox worker after authorizing identity.
- Resend PR #170 remains untouched; operator delivery test continues to work.

## Not implemented / required before public launch
1. Authenticated account sessions linked to the seller's confirmed Polygon token ownership.
2. A server-owned, fresh ownership verifier, seller confirmation token and protected activation path.
3. Buyer identity, a seller-private inbox endpoint, and an outbox worker resolving verified account emails.
4. Retry/dedup worker and notification status reconciliation. No duplicate deliveries on retries.
5. Seller acceptance/counteroffer policy, Stripe payment and transfer separately.

The current Skin App UI stays clearly labeled demo; no fake buyer/seller identity may create durable records or send a real transactional email.
