# Corrected marketplace boundary: NFT protected customer file

**Authority:** Third Party purchase -> trusted registration JSON/file handoff -> NFT registration intake -> NFT encrypted Owners_Accounts record. Marketplace authentication and notification delivery must operate inside NFT.

## Removed/superseded
- Direct Third Party/Clerk session verification module from PR #177.
- Third Party account bridge module and accompanying scripts/docs.
- PR #178 (direct Clerk primary-email API lookup) **closed unmerged**.
- No new Third Party <> NFT runtime connection is allowed for the marketplace.

## Existing facts verified in code
`server/encryptedCustomerRegistration.mjs` stores Clerk *identity references* in an AES-256-GCM encrypted payload and a keyed HMAC lookup on NFT Directus. The inbound `customer` fields today are **only** `clerk_user_id` and `clerk_issuer`. It does not include an email address. NFT cannot currently send an actual challenge to a known customer email purely from that file. The NFT DB has an old plaintext `email` column; **do not populate it**.

## Replacement flow
1. From the trusted, payment-verified Third Party backend, extend the existing one-way protected JSON/file **contract** with an explicitly attested verified customer email, not merely browser-typed email. Make this an additive, versioned change: never silently trust fields in unverified files.
2. NFT intake validates signed/authorized handoff and copy/customer identity consistency. Encrypt verified email in the *NFT vault* using the existing encryption primitive; never write plaintext email or keys to a public row.
3. Skin App user enters email; NFT privately matches a protected email lookup, reveals no account enumeration, and issues a short-lived rate-limited one-time email challenge via server-controlled Resend.
4. After challenge consumption, NFT issues its **own** expiring session bound to `AJINE-CUSTOMER-...`. Server checks this session; browser must never assert `verifiedByNftServer` or `emailChallengeVerified` on its own.
5. Seller must independently pass Polygon ownership before listing. Authenticated buyer bid calls #176 transactional offer+outbox; #175 uses NFT vault verified seller contact only.
6. No reuse of Third Party Clerk JWTs, no Clerk Backend API, no shared customer DB, no direct live account lookup, no payment or NFT transfer.

## This PR
Removes the inappropriate direct integration and introduces a **private, fail-closed admission adapter** that accepts only trusted NFT-issued and email-verified customer sessions. This is a server-side foundation, not a complete signed session implementation. There is no live UI wiring, email challenge API, customer email migration, or enabled automatic sender. The existing purchase pipeline and encrypted vault are left unchanged.

Deterministic test: `node scripts/test-marketplace-nft-customer-admission.mjs`.
