# SOP — New Macro dilution collection

Applies to every new destination collection, including future collections created directly in Directus. Collection setup and dilution are independent of Arena, standard orders and Second Chance.

## 1. Create the draft

- Create one master collection with a unique collection code and display name.
- Create its character records, rarity tiers and planned quantities; link one or more releases as appropriate with the matching declared quantities.
- Keep distribution disabled and the request in draft. Upload and link front and back artwork for every character.
- Confirm total planned destination quantity equals the dilution request for original Street Pharaohs Common. Keep the existing global Macro edition and source policy; do not create new Macro supply.

## 2. Mandatory Directus folder/page setup (before declaring the draft ready)

Run once after creating the records, and rerun when another collection is added. From the NFT checkout:

```bash
git pull --ff-only origin main
AJINE_CONFIRM_MACRO_COLLECTION_SETUP=YES \
PGSSLMODE=require \
node scripts/setup-macro-collection-views.mjs --apply
```

Uses the existing NFT database environment (AJINE_CAMPAIGN_DATABASE_URL or DATABASE_URL); do not paste credentials in chat. Without --apply the command previews and does not write metadata.

The command runs both existing guarded view installers, then verifies one bookmark for each collection in all applicable views:

| Directus location | Filter | Purpose |
| --- | --- | --- |
| Macro Collection Character Registry | Master collection code | Character name, rarity, planned quantity, front/back artwork |
| Macro Serial Log | Character's master collection code | Planned and declared serial quantities and destination ranges |
| Dilution Serial Log | Destination collection code | Individual original-source to new-destination serial pairs |

Street Pharaohs has character and release pages but is excluded from destination dilution bookmarks. An empty destination lineage page before dilution is correct. Legacy batches with no verifiable original serial pairs must not be fabricated or re-injected.

Require `setupComplete:true` and a positive bookmark ID in all three locations for the new destination. Refresh Directus and open the pages to confirm readability. If a child installer fails, stop and repair it; the command is rerunnable and will not duplicate views. The two child metadata transactions commit separately; do not report complete if either fails. New collections created in Directus do not automatically run this command: this is a mandatory operator step. No changes to inventory, journal, serial records, permissions or distribution.

## 3. Independently submit and process dilution

When the saved draft, artwork and quantities are correct, click the **Submit Dilution Request** control once. Confirm serial_submitted and the sealed blueprint. This only queues the request, not an Arena drop.

Run the guarded read-only/rollback execution preflight for the actual request ID before authorized live execution. Verify the source and destination quantities match, unique serials and artwork pairs are complete, the journal and ledger agree, and total Macro inventory stays unchanged. Do not re-run an already confirmed request.

## 4. Completion checks

- Request confirmed and transfer reference populated.
- Source Common serials and destination serials visible in the destination's Dilution Serial Log.
- Destination serial ranges and quantities visible in its Macro Serial Log.
- Artwork and character rows visible in its Character Registry.
- Journal debit and credit units match; Macro inventory total unchanged.
- No Arena drop, mint, or duplicate injection triggered.

If the display is stale, refresh it and repair views only; never create extra stock or lineage to fix a display problem.
