# NFT marketplace separation contract — current

The Third Party album purchase delivers existing protected registration JSON to NFT. That purchase/registration pipeline is unchanged.

**Skin App email is enrolled only inside NFT after real PIN verification**, not through a second customer-email JSON/file handoff.

The encrypted `Owners_Accounts` vault stores the verified marketplace contact, and the existing marketplace outbox resolves that contact from NFT for bid and reply notifications.

Skin App's current fixed PIN is a demo and must not save live verified emails. Real NFT challenge delivery, atomic PIN consumption, NFT-issued account sessions and ownership checks remain to be implemented before activating the buyer/seller email cycle.

Direct Third Party / Clerk marketplace runtime lookups remain prohibited. PR #178 was closed; PR #180 separate email-file path was superseded and removed in this correction.

See `docs/skin-app-verified-marketplace-contact.md` for exact code and limitations.
