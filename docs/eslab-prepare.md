# E-Slab preparation

Deploy the NFT side before stripe-beta and the account UI. Apply scripts/eslab-prepare.sql once on the NFT database after the two existing export tables. The API uses AJINE_CAMPAIGN_DATABASE_URL for that database and AJINE_COMMERCIAL_READONLY_DATABASE_URL for account records and both artwork projections. Install dependencies with native sharp support. Supply a dedicated, persistent Ed25519 PKCS8 private key as the secret ESLAB_SIGNING_KEY_PEM with real PEM line breaks. Keep it outside Git and separate from wallet credentials. Existing signatures depend on that key. Plan public-key retention before any rotation.

## Album front

Use the cover already displayed in My Account. The read-only commercial connection needs SELECT access to player_manifests (id, share_id, "coverUrl"). The NFT service needs SELECT and INSERT access to ajine_private.eslab_album_fronts. No local file or new database migration is required.

The release, share ID and exact URL must agree between the authenticated ownership record and the catalog. On first use the server reads the registered S3 project cover directly, refuses redirects and validates the full image (PNG, JPEG or WebP up to 2,250,000 bytes). It freezes the bytes and SHA-256 for this release in the package transaction. The first snapshot establishes the current artwork, and cannot prove what was served historically. Existing snapshots, including operator imports, are never replaced. Retries use stored bytes.

An inaccessible source during first use, changed URL, mismatch, unreadable image, incomplete assignment or unverified additional card holds preparation. The first preparation corroborates IPFS assignments against pinned metadata. An HTTPS registry reference uses the registered assignment without requesting live album metadata. Additional cards require pinned evidence. The package contains a snapshot of the registered NFT reference and the selected copy's artwork. It carries no payment data, private keys, account login, audio or transfer authorization.

## Staging check

Use a verified minted Amoy copy. Accept the agreement and check the ownership_record_id on the pending request. Confirm Export. Check package_status, package_ready_at and package_sha256. The existing status field tracks authorization separately and stays pending until withdrawn. The private holding room contains the signed JSON file (manifest.eslab.file), its detached signature and digest. The .brx filename is manifest.fileName. The exact UTF-8 file string is signed. Keep the file private. Only a receipt is returned. No NFC submission or ownership transfer is enabled.

Reopen the same copy via Export. Verify the request ID, file digest and timestamp stay unchanged. A withdrawn request must fail recovery. A later submission needs fresh ownership, authorization, slab identity and replay checks. Never treat readiness alone as permission to release.

Run `node --test tests/eslabPackage.test.mjs` with development dependencies installed. The tests use an isolated PostgreSQL engine with fixture tables and no live credentials.

## Private export history and missing mint records

Apply scripts/eslab-history.sql to the NFT database after scripts/eslab-prepare.sql. Look up ajine_private.eslab_export_history by export_id. Existing request UUIDs and requested_at timestamps are reused. prepared_at means the signed file was stored. exported_at remains null until a future verified delivery step. Keep the request and history private even after collectible display is removed. The view relies only on retained export_requests rows. Never delete these rows during account display cleanup.

Only authenticated preparation may reconcile a missing NFT_Registry entry. Configure POLYGON_AMOY_RPC_URL, AJINE_AMOY_NFT_CONTRACT and AJINE_AMOY_CUSTODY_ADDRESS on the NFT API. The read-only commercial connection needs access to ownership_records including the mint transaction hash and wallet. The NFT role needs insert and lock rights on NFT_Registry. No signer for blockchain transactions is required. The registry insert commits with the holding-room package. A missing or invalid account cover, conflicting evidence or failed proof leaves the original request pending. Existing records are never replaced. This step does not release artwork or change account visibility.
