# AJINE NFT Skin App — Scan Register contract (design, not live)

Scope: existing NFT slabs only. QR and future cryptographic NFC can resolve the same NFT identity. Do not mint, burn, redeem, convert, or touch Jingles.

## Verification outcomes

- **owner_confirmed**: live Skin App identity verified, live Polygon ownerOf matches an authenticated wallet binding to the customer, and NFT/slab identification valid. A registry-only match must NOT produce this result.
- **valid_nft_not_owner**: NFT exists and Polygon proof is valid, but authenticated scanner is not verified as current owner. This is ordinary viewing, not theft.
- **nft_found_ownership_unverified**: registry entry exists but scanner identity, current on-chain owner, slab cryptographic authentication, or wallet binding is missing.
- **nft_invalid_or_not_found**: identifier/proof invalid or no verified NFT.
- **nfc_authentication_failed**: NFC presented but cryptographic proof fails; this is not by itself evidence of theft.
- **reported_missing**: a separate owner-submitted, authenticated, reviewed report. Do not derive it from a non-owner scan.

## Future private scan audit (not implemented)

- Server-validated, generated scan event ID and timestamp
- NFT identifier: chain ID, contract address, token ID
- Scan method (QR/NFC) and corresponding proof outcome
- Authenticated AJINE customer reference, only if a verified app session exists; never accept identity supplied by browser form fields
- NFT registry validity and independent Polygon ownerOf verification status
- Match status of verified wallet binding, never guessed from names, email or historical purchase
- Separate, private loss report reference and resolution state, only if an authorized owner submits a report
- Security access controls, retention limits, anti-abuse/rate limiting, and minimal device signals

Do not publicly expose scan history, users' identities, wallet binding, raw NFC cryptograms, or location. Do not automatically flag or accuse a scanner. An NFC UID, static QR, or demo PIN does not prove identity. An exported NFT stays active and can be transferred; current owner is determined at verification time by the chain.

## Current mock

The Skin App Lab provides synthetic owner and non-owner scenarios and an in-memory history cleared on reset/reload. No production customer identities, evidence, durable audit log or stolen-NFT list exists yet. The existing read-only NFT registry check continues to indicate chainVerified=false and ownershipVerified=false.

## Future owner scan notifications (not implemented)

When a verified NFT's QR or cryptographic NFC chip is scanned by an independently authenticated device that is **not** the current verified owner's device, the system may notify the current, verified owner. The notification must distinguish these events from ordinary scans, and must not claim theft.

Suggested owner-facing message: "Security notice: Your NFT was scanned from another device. We are letting you know so you can review unexpected activity. This scan does not mean your NFT was transferred or stolen."

- Notify only the **current verified owner** determined by Polygon and verified AJINE wallet binding, not the original buyer by default (export and resale can change ownership).
- Require proof that the scan came from a genuine verification event; do not allow arbitrary anonymous QR queries to spam owners with alerts.
- Rate-limit, deduplicate and allow owner notification preferences; avoid exposing scanner identity, detailed location, device fingerprints or other personal information in owner alerts.
- Record a minimally necessary, authenticated scan event in a private audit service, with retention limits and restricted access. Where authentication is unavailable, store no claimed person identity.
- Never turn a non-owner scan into a stolen-NFT designation or a list of suspected users. Lost/stolen reports require independent owner authorization and review.
- NFC authenticity and app-session verification are not available yet. No real notifications should be dispatched until these prerequisites are implemented and tested.

The current lab provides **simulated** security notices only, in React memory. No email, SMS, push notification, owner lookup or persistent audit is invoked.
