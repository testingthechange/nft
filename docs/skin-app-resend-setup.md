# Block Radius NFT marketplace — Resend integration

## What is implemented
The existing NFT API service (Render: `ajine-nft-api`) now has a server-only Resend transport. The Skin App buyer/seller marketplace remains synthetic; none of its demo buttons send an email. The only exposed mail endpoint is an **operator-authenticated test** to one predefined address. No customer-supplied destination or message is accepted.

## Render configuration — AJINE NFT API service only

Set the following **secret** environment variables in the Render service dashboard (never in React, GitHub, Vite, or browser code):

- `RESEND_API_KEY`: Resend send-capable API key, stored only on server.
- `AJINE_MARKETPLACE_EMAIL_FROM`: verified sender on a domain authorized in the Resend account, e.g. `Block Radius <notice@your-verified-domain.example>` is **not accepted** by the current strict address parser; use just `notice@your-verified-domain.example`.
- `AJINE_MARKETPLACE_EMAIL_TEST_TO`: explicitly approved test inbox you control.
- `AJINE_MARKETPLACE_EMAIL_OPERATOR_TOKEN`: at least 32 randomly generated characters; distinct from other tokens.
- `AJINE_MARKETPLACE_EMAIL_TEST_EVENT_ID`: `test-` followed by at least six letters/numbers/dashes/underscores, unique per intentional test.
- `AJINE_MARKETPLACE_EMAIL_ENABLED`: `true` only when ready to test. Leave absent/false initially.

Verify the sending domain in Resend, including required DNS records, before enabling. Do not enter API key values in chat or a source file.

## One deliberate delivery test

Use an operator terminal, not the public UI:

```sh
read -s "TOKEN?Operator token: "
echo
curl -sS -X POST https://ajine-nft-api.onrender.com/api/marketplace/email/test \
  -H "Authorization: Bearer ${TOKEN}"
unset TOKEN
```

An HTTP 200 response with `providerAccepted: true` means Resend accepted the test. Confirm receipt in the designated inbox. Reusing the same event id is protected by Resend idempotency for its provider retention window (currently 24 hours); for longer-term deduplication of real offers, persist a database outbox.

## Production offer email is NOT enabled

Before connecting buyer Submit Bid or seller Accept/Decline, build:
1. authenticated buyer and seller identity from real account/session, not the Skin App mock;
2. server-side proof that the seller owns the listed NFT and listing is authorized;
3. persistent listing, bid, and offer notification records with unique event IDs and concurrency protection;
4. server-side retrieval of verified seller email from private records (never client-supplied);
5. dedicated delivery outbox with idempotency across provider-retention windows and failure reconciliation;
6. rate limits, notification preferences, and safe sender/recipient validation.

Only after these conditions are verified should backend events call `sendMarketplaceEmail` with a server-created recipient and notice id. Seller inbox and customer emails remain previews until that stage. Payment and chain transfer remain separate.

## Test commands

`node scripts/test-marketplace-resend.mjs` — deterministic local test with stubbed fetch, no network/email.
