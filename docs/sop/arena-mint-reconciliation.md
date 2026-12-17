# Arena mint reconciliation (no new room or PO)

## ARENA51 live readback — December 16, 2026 PST

- 50 paid and registered Arena copies; 28 stored mint proofs, 22 reconciliation-required attempts with no stored transaction hash/token ID.
- Public copy 51 has a stored mint proof and is excluded from recovery.
- Single sealed Macro receipt, 51 cards and 102 balanced journal lines; Micro issued 51 including the public purchase.
- One finalized bonus artifact exists; its owner record does not yet contain mint proof.
- Render recorded 29 submitted transactions for the album (including the public copy); no further submission hash was logged during the failures. This alone does **not** prove the other copies are unminted. The former worker log swallowed the cause; the revised log emits a safe error code.

## Operator procedure

Do not reset the room, delete attempt rows, reprint cards, adjust stock, or change either ledger. Do not disclose RPC URLs, signer keys or credentials.

1. With the existing NFT database and Amoy RPC settings available locally, run the **read-only** audit:

   ```sh
   PGSSLMODE=require node scripts/reconcile-arena-mint-attempts.mjs share_930655
   ```

   It inspects the actual Amoy contract, latest and two-block-old copy mappings, pending versus latest signer nonce and available signer balance. When the existing custody address is available, it also estimates the maximum fee for one held copy without sending a transaction. Missing/uncertain evidence, a positive token mapping or recorded proof is a hold. Report only the JSON summary.

2. If funds are insufficient, replenish the existing **testnet** signer wallet through the established operator process and rerun the audit. If the audit reports a positive or unsettled mapping, recorded proof or pending transaction, do not enable retry. Independently recover an existing confirmed transaction using the existing verified-return path; never mint that copy again.

3. Only after all held rows are confirmed unminted, the signer has funding, and the same approved share and existing mint settings/credentials are configured, explicitly authorize the guarded resume:

   ```sh
   AJINE_CONFIRM_ARENA_MINT_RECONCILIATION=YES PGSSLMODE=require node scripts/reconcile-arena-mint-attempts.mjs share_930655 --apply
   ```

   This requires the existing share-scoped mint and permanent-delivery guards. It acquires the normal Arena/Standard mint worker advisory lock, rechecks each exact copy and signer funding, resumes its existing hashless reconciliation row, uses existing verified delivery/mint logic and stops on any failed or ambiguous result. Do not run another mint operator concurrently. No automatic retry is enabled by this change.

4. Verify 50/50 Arena ownership proofs and public copy 51 separately, confirm the bonus metadata and six-side account view, and check that Micro/Macro receipt and journal totals did not change. A stored database proof is not a substitute for the existing independent Polygon verification.

