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

## Activation stays off

The worker is disabled unless all of these are explicitly configured:
`AJINE_ARENA_MACRO_PO_ENABLED=true`,
`AJINE_ARENA_MACRO_PO_SHARE` scoped to the approved test album,
a stable private `AJINE_ARENA_SECOND_CHANCE_SECRET` (32+ characters),
and the existing campaign and commercial read-only PostgreSQL URLs.

Do not enable live fulfillment yet. This receipt is Macro staging only,
not a reconciled complete room receipt. The remaining integration must
connect the room entrance receipt to commercial allocation, bind each staged product to a unique assigned
album copy, prevent the legacy post-mint path from printing again, and
publish confirmed two-/three-card ownership artwork only after the drop.
No mode switch, public sales policy, room expansion or ledger history
changes are made by this stage.


## Room entrance (second guarded stage)

Install the immutable entrance receipt schema:
```sh
AJINE_CONFIRM_ARENA_ROOM_ENTRANCE_SCHEMA=YES PGSSLMODE=require \
node scripts/install-arena-room-entrance-receipts.mjs --apply
```
No inventory moves at installation. The conditional room stage is OFF until
`AJINE_ARENA_ROOM_STAGE_ENABLED=true` in addition to the Macro PO gates.
It verifies the committed Macro receipt and root/official journal evidence,
locks the Edition, checks that the commercial reserved copy range has no
registrations, and matches each existing Macro product privately to one
album copy. The configured Micro rarity and edition are frozen in that
package; the bonus stays paired with its base card. A 500-seat room moves
500 Micro copies from available to reserved (500 debits and 500 credits),
with 490 ordinary products and 10 three-card products. The receipt commits
in the same Micro transaction. If this stage fails, the prior Macro receipt
remains staged and the room must be retried, not reprinted.

After separately authorized commercial assignment and registration, the
existing paid-room Micro accounting now moves those exact reservations
from reserved to issued, never deducting available a second time. This
transition remains operator guarded until the downstream drop worker is
connected. It also supplies the frozen rarity for Album Back generation.

Room entrance is a complete serialized product manifest with Macro artwork
hashes, not rendered album artwork, customer ownership or NFT metadata.
Do not enable the workers yet: the commercial receipt gate, customer
distribution and Polygon package verification still need to be connected.
