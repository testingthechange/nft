# Arena Macro PO staging — guarded integration

The commercial scheduled Drop worker seals the authoritative commercial PO.
The NFT worker reads it with its existing commercial read-only database
connection. No new HTTP endpoint, public credentials or customer identifiers
are introduced.

Scope: only a fixed-capacity, fully paid room, with allocated copy range equal
to capacity, matching Edition Micro, and a due scheduled drop. Until demand and
partial-sale policy is established, other rooms hold without printing.
The current Second Chance rule is floor(room positions × 2%). At 500 seats,
the single PO stages 490 ordinary cards and 10 pairs (10 Common base roots +
10 normal bonus cards), totaling 510 distinct serials. Rarity and artwork
resolve through existing global Macro selection, including confirmed dilution
replacements. No dilution runs.

The NFT transaction commits all Macro/Second Chance print journal postings,
the official ledger readback, Directus report refresh and an immutable
`ajine_private.arena_macro_po_receipts` row together. The receipt has original
cards and paired cards with verified product serial, root serial, journal
transaction, artwork hashes and Second Chance ID. It does not contain a
customer assignment. Replays verify the exact receipt without drawing again.

## Operator checks (no activation)

Install the private receipt schema after merging:
```sh
AJINE_CONFIRM_ARENA_MACRO_PO_SCHEMA=YES PGSSLMODE=require \
node scripts/install-arena-macro-po-receipts.mjs --apply
```

When a real test campaign has a fully paid sealed PO, and both existing DB
connections are configured, rehearse the entire transaction with mandatory
rollback:
```sh
PGSSLMODE=require node scripts/test-arena-macro-po-rollback.mjs share_123
```
Replace the example share with that actual test campaign's ID.
A successful rehearsal reports balanced debit and credit counts,
`receiptCommitted:false`, `rolledBack:true`, and no inventory change.

## Reuse of existing Arena allocation and assembly

The existing schedule-token endpoint accepts an internal `macroPurchaseOrder`
query and returns only confirmed receipt counts. No new credentials, tables,
Micro reservation stage, or art generation. The original commercial allocator
checks that exact PO before assigning album copies. Its existing paid-slot
registration and Micro journal remain the source of truth. The existing
Arena mint worker invokes the existing Micro room accounting function once
after the full paid room is registered and independently inspected; it uses
the same explicit `AJINE_CONFIRM_ARENA_MICRO_ROOM=YES` confirmation. The
legacy post-mint Macro handoff skips rooms already filled by a PO. The edition
gathering adapter reads the existing printed card for each verified paid
slot (with its intact Second Chance pair, if selected), rather than asking
Macro to print again. The mapping is deterministic over the receipt and does
not change the existing randomized album copy algorithm.

## Existing artifact and Polygon delivery

The permanent delivery adapter uses the already assigned receipt card(s), exact
journal root serials and verified artwork bytes. It reuses the existing
registration/assembly writers, album back automation and account projection.
The existing owner-facing account and album card surfaces receive two cards
(four sides), or three cards (six sides) for Second Chance. The bonus keeps
its own product serial, rarity, artwork hashes and Second Chance ID.
Before mint the metadata endpoint independently reads the exact committed
assignment, registered primary artwork and stored owner artifact, including
the album back. The existing mint verifier requires the exact primary and
bonus metadata (or absence of bonus for an ordinary slot). The existing
contract remains one album-copy token; both mystery records are part of its
metadata, not independent on-chain tokens.

## Activation stays off

The worker is disabled unless all of these are explicitly configured:
`AJINE_ARENA_MACRO_PO_ENABLED=true`,
`AJINE_ARENA_MACRO_PO_SHARE` scoped to the approved test album,
a stable private `AJINE_ARENA_SECOND_CHANCE_SECRET` (32+ characters),
and the existing campaign and commercial read-only PostgreSQL URLs.

The commercial handoff remains opt-in via
`AJINE_ALBUM_ARENA_PO_HANDOFF_ENABLED=true`. Permanent delivery additionally
requires `AJINE_ARENA_PERMANENT_DELIVERY_ENABLED=true`, the existing
`AJINE_ALBUM_ARENA_MINT_ENABLED=true` and `AJINE_ALBUM_ARENA_MINT_SHARE` set to
the same approved share as the Macro PO scope. Existing mint authorization
guards, album back delivery credentials and permanent artifact connection
requirements remain intact. Keep live fulfillment off until both repos are
deployed and a scoped test room is explicitly approved. The delivery change
requires no additional schema. No mode switch, public sales policy, room
expansion or ledger history changes are made by this stage.

