# Install AJINE NFT marketplace schema

Manual installation only. The Render database query connector is read-only. The installer never runs during deployment.

1. Merge this PR, then run `git pull origin main` in the NFT repo.
2. Obtain the **external database URL** for Render `ajine-nft-postgres` (database `ajine_nft_postgres`). Never use the commercial `directus_h9v5` URL.
3. Run in Mac zsh (do not paste credentials into chat):

```sh
read -s "NFT_DATABASE_URL?Paste AJINE NFT external database URL: "
echo
export NFT_DATABASE_URL
export CONFIRM_MARKETPLACE_DB_INSTALL=ajine_nft_postgres
node scripts/install-marketplace-db.mjs
unset NFT_DATABASE_URL CONFIRM_MARKETPLACE_DB_INSTALL
```

Expected `INSTALLED_AND_VERIFIED; database=ajine_nft_postgres; tables=3; demo_rows=0` (or `ALREADY_INSTALLED`). Installer checks the actual target database, requires explicit confirmation, refuses partial installs, then verifies the three relations. No example records, UI wiring, email sends, payments, or transfers.
