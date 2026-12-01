# Skin App verified email -> NFT marketplace contact (replacement for #180)

## Found setup step
`src/SkinAppWizard.jsx` is a synthetic preview: name Alex Morgan, PIN 482915. The existing fake PIN is NOT proof of email ownership and must never enroll an actual marketplace contact. The demo now collects an email visually but explicitly does not register or save it.

## New NFT-only backend flow
1. Skin App user enters email and confirms the masked identity.
2. NFT sends a PIN through existing server-controlled Resend (real OTP endpoint not yet wired).
3. NFT-owned challenge store validates and **atomically consumes** the PIN and resolves the bound `AJINE-CUSTOMER-...` ID (real verifier not yet wired).
4. Call `saveEmailAfterVerifiedSkinPin` with an NFT-server-owned `consumeVerifiedChallenge` implementation. The contact is encrypted into the EXISTING `Owners_Accounts.customer_encrypted_payload` AES-256-GCM envelope. No new email field, table, JSON file, database migration or secondary email collection is required.
5. For a seller bid / buyer response, `deliverNextNftMarketplaceEmail` uses `resolveNftMarketplaceRecipient` to decrypt ONLY the verified account's address within NFT, then forwards it privately to existing Resend sender. One inbox may be used for both buyer and seller in a controlled test.
6. The existing `marketplace_email_outbox` recipient account IDs remain unchanged. No payment, transfer or live marketplace browser submission enabled.

## Obsolete code removed
The separate inbound customer-email JSON/file path added by #180 has been deleted:
`server/customerVerifiedEmailFile.mjs`,
`server/customerEncryptedEmailAttach.mjs`,
`scripts/install-customer-email-lookup.mjs`,
`scripts/test-customer-email-file.mjs`,
`docs/customer-verified-email-file.md`.

## Safety and scope
- Purchase-to-NFT JSON and customer encryption key derivation unchanged.
- No NFT-to-Third Party / Clerk API integration.
- The backend code **does not send PINs** or declare real Skin App sessions active. It is waiting for NFT-owned PIN validation and persisted session authorization. Do NOT pass verification flags from browser requests or reuse demo PIN.
- The private mail dispatcher wrapper is NOT scheduled or routed to the public app.
- Current vault update reads, encrypts and PATCHes an existing envelope. For concurrent production enrollment, implement a transaction/optimistic version check or an atomic vault-write service before enabling writes for real users.
- Tests: `node scripts/test-skin-app-verified-contact.mjs`.
