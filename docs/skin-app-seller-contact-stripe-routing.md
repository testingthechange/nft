# Skin App seller final acceptance and resale Stripe routing — mock-to-live

The current implementation is synthetic only: no real email, text, seller identity, Stripe account creation, payment, contact exchange, Directus write, or Polygon transfer.

## Seller acceptance after incoming bid

- Seller first accepts a bid in their private Skin App inbox.
- Seller selects exactly one contact channel: **Email me** or **Text me**. This is **not** authorization to make the seller's details public.
- Seller explicitly checks the consent box to confirm acceptance and limited disclosure to the intended buyer.
- Contact details are private; in the live system, store them in protected backend records. Do not render them in buyer search, send them to unauthenticated buyers, or expose them before the relevant payment and seller verification requirements are met.
- In the demo, no contact information is sent and the confirmation preview lives only in page memory.

## Seller-accepted offer pricing in the mock

The actual accepted bid amount (not the old listing ask) determines the branch:
- **Under $300**: free platform service, no Stripe payment route; seller and buyer can arrange transfer after independent verification.
- **$300–$699.99**: Stripe marketplace route placeholder, buyer total equals accepted price + $25 platform service fee.
- **$700 and above**: sales-assisted Stripe route placeholder, buyer total equals accepted price + provisional **22%** commission; require staff involvement/approval. Existing listing-review requirement continues.

The above 22% figure is a provisional business rule. Card processing costs, tax, refunds, physical slab shipping and seller net proceeds must be resolved before live payments. Do not represent the entire charge as AJINE revenue.

## Stripe architecture (decision pending)

The user requested a second Stripe account for 22% commissions. **Neither account is created or configured by this PR.** The mock shows distinct routing destinations only.

Before a live implementation:
1. Determine whether Stripe Connect (a platform with seller connected accounts and separate fee policies) meets payment and seller payout needs; this often avoids operating unrelated Stripe merchant accounts.
2. If business/accounting requires an independently separate Stripe merchant account, provision and configure it explicitly, with separate test keys, webhook secrets, settlement and refund handling.
3. Never repurpose the existing third-party album purchase Stripe sandbox or its keys.
4. Server-side calculate totals; confirm accepted price and fee policy version; independently verify seller NFT control and buyer account.
5. Use verified Stripe webhooks before marking a payment complete. Do not automatically transfer Polygon NFTs or expose seller contacts merely because a checkout screen loaded.
6. Separate staging credentials and live credentials; do not add any real credentials to the repository.

## Current scope

Only Skin App mock logic and UI are changed. No existing mint, burn, export, NFC, Stripe beta, Directus or Polygon operations are modified.
