# Standard and Arena Standard admission

The album's release mode never changes. Both public purchase types use the existing Standard registration, artwork assembly, Macro draw and verified Amoy mint path.

- Ordinary Standard reads the current Standard manifest and slot-zero registration without reading Arena tables.
- Arena Standard is admitted after guarded checkout has verified the public release and closed room. The NFT reader rechecks the exact current Arena manifest, sold-out closure before registration, immutable matching Micro Edition, and a slot-zero copy number from the first public copy through the Edition's last copy. Its first public copy is the sealed Edition's first copy plus the room ceiling (e.g. #51 after seats #1–50).
- The public purchase cannot depend on reservations freezing at drop time, a room PO, Gathering inspection, or a completed drop. Presale registrations never use the Standard printer.
- Existing paid-registration evidence, serial assignment, complete artwork, Polygon verification and immutable mint-attempt idempotency remain required. Never re-mint an already stored copy.
- If Arena admission fails to read, hold Arena Standard only, log `ARENA_STANDARD_ADMISSION_HELD`, and continue separately eligible ordinary Standard purchases. Do not expand database permissions by default.

## Verification

```sh
node --test tests/standardReleaseAdmission.test.mjs
PGSSLMODE=require node scripts/check-standard-release-admission.mjs
```

The second command runs 15 pure SQL fixture scenarios on the commercial PostgreSQL engine in a read-only transaction. No orders, registrations, allocation, inventory, journal or mint changes occur. It requires the existing `AJINE_COMMERCIAL_READONLY_DATABASE_URL`.

ARENA51 copy #51 (registration 39) was delayed on Dec 16, 2026 by the old drop gate and a reader-permission hold. It is already stored as Amoy token 14. Do not remint it. Verify that a new paid public copy can complete before the scheduled drop with its room closed, then verify the normal Arena drop still distributes only its own reserved copies.
