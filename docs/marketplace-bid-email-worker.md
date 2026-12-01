# Seller bid-email delivery hook

This PR adds the private outbox dispatcher for the next marketplace stage.

When an authenticated buyer sends a bid, `persistVerifiedOffer` (PR #172) writes the offer and a `seller_new_offer` event in one database transaction. `deliverNextMarketplaceNotice` processes only persisted events, resolves the recipient from an externally provided **verified account registry**, and delivers via existing Resend #170. The email is labeled SELLER and includes card, bid amount, listing number, and a reminder that no sale has happened.

Guardrails:
- No public endpoint, mock-button email send, payment, or transfer.
- No browser-supplied seller email.
- Only a trusted server process may provide the account-email resolver.
- Existing outbox `event_key` supplies Resend idempotency; concurrent dispatchers skip locked records.
- Retry errors roll back and leave event pending; provider id is persisted after acceptance.
- Test buyer/seller routing to one mailbox is possible later through a **server-side** authorized account fixture, never a client setting.

**Not active yet:** No verified identity/email lookup or worker scheduler is installed and the UI is synthetic. To turn on automatic sending, wire actual authenticated seller accounts, call the existing persistence functions from trusted bid API, and invoke the dispatcher from a controlled backend worker. Do not change the frozen Resend secret configuration.

Local deterministic checks: `node scripts/test-marketplace-bid-email-worker.mjs`.
