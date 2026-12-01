# Reuse Third Party Clerk verified email addresses

The Third Party commercial site already uses Clerk for customer registration and sign-in. The marketplace must use that exact same Clerk instance, **not** a new customer table.

This PR implements a server-only lookup to Clerk Backend API GET /v1/users/{user_id} for the signed user ID; it requires the primary email record to show verification.status='verified'. No browser email addresses, demo PINs, seller IDs, or unverified/secondary emails are accepted.

The resolved email can be supplied as a `resolveVerifiedRecipient` callback to the existing outbox worker (#175). The new `authenticateMarketplaceBuyer` helper combines the trusted #177 JWT identity with the verified Clerk email and can supply the session context required by #176. **No public API endpoint or browser wiring is enabled yet.**

## Required configuration
- NFT API server: `CLERK_JWT_ISSUER` and optional `CLERK_JWT_AUDIENCE`, exactly matching Third Party
- NFT API server: `CLERK_SECRET_KEY` (same Clerk project as Third Party, kept secret in Render; never expose in chat, GitHub, or client)
- `RESEND_API_KEY` stays unchanged and frozen

## Remaining for automatic seller notification
- protected API route from signed-in Third Party UI to submit authenticated bids
- only verified owned listing IDs and genuine seller wallets, NOT the synthetic Skin App
- private outbox execution scheduler or secure trigger plus retry reconciliation
- stable account session handoff and CORS for permitted origins only
- authorization testing, operational rate limiting

Test locally without real credentials/network: `node scripts/test-marketplace-clerk-verified-email.mjs`.

No changes to the installed DB schema, frozen Resend settings, payments or NFT transfers.
