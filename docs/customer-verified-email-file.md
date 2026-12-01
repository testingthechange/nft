# NFT-only customer verified-email file (Step 1)

This change **does not** connect NFT to the Third Party website or Clerk API.

The existing v1 album purchase/registration handoff and `registerEncryptedCustomer` stay untouched. A separate, signed, server-to-server JSON file `customer.email.verified` is prepared to deliver customer email **only after the Third Party purchase backend has independently verified its source and ownership**. HMAC signature authenticates the file contents, not whether an email is genuinely verified; the sender must establish that proof before signing.

The NFT server-only module validates the file and matches its existing encrypted customer identity. It stores the email **inside the existing AES-256-GCM encrypted customer payload**, and stores only a keyed HMAC `customer_email_lookup` index. No plaintext email is placed into a Directus column, log, response or API route.

### Guardrails
- No new public routes, automated dispatch, OTP delivery, or live mailbox mapping.
- No direct Third Party API, Clerk JWT, or Clerk Backend API usage.
- Existing encrypted customer records are preserved; no new accounts are created.
- Existing email mismatch fails closed. Schema changes are additive and not automatically applied.
- `AJINE_CUSTOMER_EMAIL_HANDOFF_KEY` must be a different secret from `AJINE_CUSTOMER_REGISTRY_KEY`. Only configure it privately on the authorized sender and NFT receiver. **Do not share secrets in chat.**
- Email file is transmitted over the existing authenticated backend JSON pathway once that sender integration is approved.
- Note: file's `registration_id` is signed but not cross-checked against an existing registration in this isolated helper. Production activation must first check the exact paid registration, original customer and file freshness, and implement replay protection and concurrency-safe updates.

### Deployment status
The encryption/validation components and schema-preparation script are inert until invoked by a separately authorized integration. To enable actual customer email delivery, we must (a) implement the trusted verified email extraction and file sender in Third Party, (b) verify exact registration correspondence in NFT, (c) install the keyed lookup column after inspection, and (d) wire the authenticated NFT intake. Do not assume automatic seller mail from this PR.

Offline test: `node scripts/test-customer-email-file.mjs`.
