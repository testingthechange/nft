# Third Party account identity for NFT marketplace

The commercial Third Party site already uses Clerk sessions in `testingthechange/webshell222/server/pipeline1ClerkIdentity.mjs`. This PR ports that server-verification contract into the NFT API as `marketplaceClerkIdentity.mjs` and adds a narrow identity adapter.

## Confirmed
- Verify Third Party-issued Clerk JWT (issuer, optional audience, signed RS256 JWKS key, session ID, timestamps, subject and allowed Third Party origin).
- Derive canonical Clerk `user_` ID from signed session. No browser-provided seller/buyer ID.
- Return `emailVerified:false` by default: a Clerk token by itself does NOT prove the email is verified or that the user owns an NFT.
- Existing `SkinAppWizard` still uses a fake PIN and **must not** call real marketplace storage or Resend.

## Next integration boundary
1. Establish authenticated Third Party -> NFT marketplace session handoff, with production Clerk issuer configuration.
2. Query Clerk/owned account registry server-side for verified recipient email.
3. Verify current Polygon ownership and registration-to-wallet link for seller activation.
4. Use existing #176 bid admission and #175 outbox mail worker.
5. After the above tests, replace demo Submit Bid with a protected request. Both BUYER TEST and SELLER TEST may route to the same verified test mailbox under a strictly server-controlled sandbox flag.

No public endpoint or UI activation, no payment/transfer, no schema change, and no modification to frozen Resend/DB settings.
