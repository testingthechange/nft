# Authenticated buyer bid admission

Server-only function: `submitAuthenticatedMarketplaceBid({identity,body})`.

- An actual backend account/session verifier must supply `identity` with `authenticated: true`, `emailVerified: true`, and an account ID read server-side. Do not permit callers to set these values from the browser.
- Rejects `SkinAppWizard` demo identity, unauthenticated sessions, fabricated IDs and malformed price input.
- Uses installed `marketplace_offers` and `marketplace_email_outbox` via #172 transactional persistence, targeting active listings only.
- Returns `notification: queued` after database commit. Does **not** claim an email was sent.
- The verified-recipient worker #175 sends once an authorized worker/scheduler and account email resolver are connected.
- No public route, test Gmail mapping, live sends, Stripe charge, or Polygon transfer.
- Frozen schema #173 and Resend #170 untouched.

To make the current `Submit Bid (Demo)` button live, first replace the Skin App demo identity with a real authenticated session, verify the buyer and seller account mappings, and expose a session-protected API route that calls this function. Current mock buyer/seller IDs must never gain database write access.
