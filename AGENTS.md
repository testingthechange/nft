# NFT repository operating instructions

## Macro dilution collection setup

For **every new Macro dilution collection**, follow [the collection setup SOP](docs/sop/macro-collection-setup.md). After creating the master collection, characters and releases, run `scripts/setup-macro-collection-views.mjs` with the operator's confirmation and check the result before declaring the setup complete.

Every destination collection needs its own Directus bookmark/page in:
- Macro Collection Character Registry (`AJINE_Characters`)
- Macro Serial Log (`AJINE_Master_Releases`)
- Dilution Serial Log (`Dilution_Serial_Log`)

Do not substitute one of these views for the others. The last view filters the existing immutable log by destination collection; it never creates lineage rows. The original Street Pharaohs collection is the source, not another dilution destination.

Do not couple collection setup or dilution to Arena drops. Setting up views must not move inventory, post accounting entries, submit dilution, change permissions, mint or fabricate prior serial lineage.
