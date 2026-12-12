// Boundary between original rarity producers and the Arena outcomes registry.
// Validate BOTH verified, persisted original results before any database writer may use them.
// No invented win/loss flags from preview fields, no registry writes, no distributions.
const nonempty = v => typeof v === 'string' && v.trim().length > 0;
const validIdentity = v => v && nonempty(v.registrationId) && nonempty(v.albumId) && nonempty(v.copyNumber);

export function prepareFinalizedArenaRarityOutcome({arena, micro, macro}) {
  if (!arena || arena.source !== 'nft.verified-arena-manufactured-seat' ||
      arena.verified !== true || arena.finalized !== true ||
      !Number.isSafeInteger(arena.campaignId) || arena.campaignId < 1 ||
      !nonempty(arena.dropExecutionId) ||
      !Number.isSafeInteger(arena.seatNumber) || arena.seatNumber < 1 ||
      !validIdentity(arena)) throw Error('VERIFIED_ARENA_SEAT_REQUIRED');

  for (const [kind, result] of [['micro',micro],['macro',macro]]) {
    if (!result || result.source !== 'nft.finalized-'+kind+'-producer' ||
        result.verified !== true || result.finalized !== true ||
        result.persisted !== true || result.assigned !== true ||
        typeof result.won !== 'boolean' ||
        !nonempty(result.evidenceRef) ||
        !validIdentity(result) ||
        ['registrationId','albumId','copyNumber'].some(k=>result[k]!==arena[k]) ||
        result.campaignId !== arena.campaignId ||
        result.dropExecutionId !== arena.dropExecutionId ||
        result.seatNumber !== arena.seatNumber)
      throw Error('FINALIZED_'+kind.toUpperCase()+'_EVIDENCE_REQUIRED');
  }
  if (micro.evidenceRef === macro.evidenceRef)
    throw Error('MICRO_MACRO_EVIDENCE_NOT_DISTINCT');
  return Object.freeze({
    schemaVersion:'arena.finalized-rarity-outcome.intake.v1',
    campaignId:arena.campaignId,
    dropExecutionId:arena.dropExecutionId,
    seatNumber:arena.seatNumber,
    registrationId:arena.registrationId,
    albumId:arena.albumId,
    copyNumber:arena.copyNumber,
    microWon:micro.won,
    macroWon:macro.won,
    microEvidenceRef:micro.evidenceRef,
    macroEvidenceRef:macro.evidenceRef,
    status:'validated_not_persisted',
    persisted:false,
    secondChanceAssigned:false,
    inventoryChanged:false
  });
}
