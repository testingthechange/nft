# Marketplace owner-scoped access layer — backend only

Introduces private owner-scoped reads for seller inbox and buyer offers, listing search limited to active listings, and a seller accept/decline transaction that writes a buyer response into the existing private outbox.

- All account IDs must come from a trusted authenticated server session, **not** a request body, URL parameter, demo PIN or synthetic NFT ID.
- The seller decision locks the listing and offer and checks the actual seller account ID before changing the offer.
- Accepting an offer does not change listing ownership, create Stripe charges, transfer an NFT, or mark a listing sold.
- No email is sent. The outbox remains a persisted queue until private verified-account email resolver and deduplicated worker are implemented.
- Frozen Resend settings and #173 database schema are untouched.
- No public endpoints exist yet; these functions must not be exposed until the verified authentication middleware is selected.

`node scripts/test-marketplace-owner-inbox.mjs` checks representative guardrails without a live database or real customer.
