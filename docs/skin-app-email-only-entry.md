# Skin App priority: email-only account lookup

The first screen requests only the email address used on the commercial Third Party site. First and Last Name have been removed. The next preview screen only repeats that email; it does **not** label a customer as matched.

## Why the actual registry sweep is held

NFT `Owners_Accounts` currently stores the authenticated Third Party user identifier and issuer inside an encrypted envelope, not the original registered email. The existing encrypted identity lookup HMAC is keyed by issuer + user ID, not by email. The email-address field in the commercial customer account has not been passed through the original purchase JSON.

Therefore, searching `Owners_Accounts` by the newly entered email **cannot reliably match existing Accounts 1 and 2**. The app must not scan arbitrary encrypted records and pretend to have matched an account.

## Next backend connection

1. Use the trusted server-side commercial registration handoff to establish a verified, account-bound email for already registered NFT customers. Do not obtain the email from an unverified browser field, and do not expose personal account names in a public response.
2. Store email encrypted in the same NFT customer vault and maintain a narrowly scoped, keyed email lookup index with unique registration/account mapping. Existing v1 purchase flow must remain backward compatible.
3. Implement a rate-limited NFT lookup/challenge endpoint, return non-enumerating responses, and send a PIN only to the established registered address.
4. Only after PIN verification allow the enrolled address to serve marketplace bid and reply notifications.

This PR intentionally contains the safe first-screen change only. It creates no real identity admission, no new Directus columns, and does not send email or activate the demo PIN.
