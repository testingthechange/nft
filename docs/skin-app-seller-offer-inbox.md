# Skin App buyer bid -> seller inbox -> seller email (mock-to-live)

All current implementation is synthetic and only survives while the marketplace mock component is mounted. No real customer mail, push, bid, purchase, wallet operation or backend write.

## Proposed live cycle

1. A logged-in buyer sees an approved listing and submits a bid in integer cents. Server rechecks listing availability and the seller's current Polygon ownership.
2. Backend creates a uniquely identified bid with buyer reference, seller reference, NFT token identity, amount, fee quote and server timestamp. A single bid creates exactly one seller inbox notification (idempotency key).
3. Authenticated seller's private Skin App **Offers Inbox** shows the bid and listing. Seller also receives an informational email, with no sensitive details beyond what the seller is authorized to view.
4. From the inbox the seller can accept or decline. An accepted bid is **not a sale**: it moves to next-stage agreement, payment and physical/NFT transfer process, to be designed and separately authorized. A declined bid is closed.
5. The buyer can see the updated offer status in My Bids. Any later payment, title/chain transfer, delivery and dispute workflow requires separate build and safeguards.
6. If seller is not verified or changed NFT ownership, block new bids or seller acceptance pending verification. Never send buyer contact details or seller-private data in public search.

## Backend implementation required later

- Private Commerce_Bids records with account authorization and seller-only access
- In-app notification records with delivered/read state and per-recipient filtering
- Resend seller notification template, verified recipient, retries and deduplication
- Server-authenticated accept/decline endpoint with one-time transition and race checks
- Buyer-side status notifications and optional account notification preferences
- Fraud/abuse limits and records retention
- Verification against existing Directus Commerce_Listings collection schema before migration

## Test mock

Buy > View Card & Enter Bid > Submit Bid (Demo) > Seller Inbox > select matching synthetic seller > see in-app offer and email preview > Accept / Decline > Buy > My Bids reflects changed status.

No real emails are sent. No claim of production readiness.
