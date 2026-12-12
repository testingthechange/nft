// Explicit Second Chance -> shared Macro distribution REQUEST contract.
// Does not allocate cards, reserve inventory, or instruct the inert Mystery Board to mint.
// Request requires each selected registration and a proposed Second Chance ID.
const text = s => typeof s === 'string' && s.trim().length > 0;
export function buildSecondChanceMacroRequest(proposal) {
  if (!proposal || proposal.schemaVersion !== 'arena.second-chance.directus-proposal.v1' ||
      proposal.status !== 'pending_atomic_ledger_persistence' ||
      proposal.assigned !== false || proposal.issued !== false ||
      proposal.inventoryChanged !== false ||
      !Number.isSafeInteger(proposal.secondChanceSelected) ||
      proposal.secondChanceSelected < 0 ||
      !Array.isArray(proposal.selections) ||
      proposal.selections.length !== proposal.secondChanceSelected)
    throw Error('SECOND_CHANCE_PROPOSAL_REQUIRED');
  const seenRegistration=new Set(),seenIds=new Set(),seenSeat=new Set();
  const recipients=proposal.selections.map(s=>{
    if (!Number.isSafeInteger(s.seatNumber) || s.seatNumber < 1 ||
        !text(s.registrationId) || !text(s.albumId) || !text(s.copyNumber) ||
        !/^SC-[A-F0-9]{32}$/.test(s.proposedSecondChanceId) ||
        seenRegistration.has(s.registrationId) ||
        seenIds.has(s.proposedSecondChanceId) ||
        seenSeat.has(s.seatNumber)) throw Error('SECOND_CHANCE_RECIPIENT_INVALID');
    seenRegistration.add(s.registrationId);
    seenIds.add(s.proposedSecondChanceId);
    seenSeat.add(s.seatNumber);
    return Object.freeze({
      seatNumber:s.seatNumber,registrationId:s.registrationId,albumId:s.albumId,
      copyNumber:s.copyNumber,secondChanceId:s.proposedSecondChanceId
    });
  });
  return JSON.stringify({
    schemaVersion:'second-chance.macro-request.v1',
    campaignId:proposal.campaignId,
    dropExecutionId:proposal.dropExecutionId,
    count:recipients.length,
    inventorySource:'global_macro_universe',
    recipients,
    status:'awaiting_ledger_commit_and_macro_allocation',
    execute:false
  });
}

export function validateSecondChanceMacroRequest(json) {
  const request=JSON.parse(json);
  if (request.schemaVersion !== 'second-chance.macro-request.v1' ||
      request.inventorySource !== 'global_macro_universe' ||
      request.execute !== false ||
      request.status !== 'awaiting_ledger_commit_and_macro_allocation' ||
      !Array.isArray(request.recipients) ||
      request.count !== request.recipients.length ||
      !Number.isSafeInteger(request.count) || request.count < 0)
    throw Error('INVALID_SECOND_CHANCE_MACRO_REQUEST');
  const seen=new Set();
  for (const r of request.recipients) {
    if (!Number.isSafeInteger(r.seatNumber) || r.seatNumber < 1 ||
        !text(r.registrationId) || !text(r.albumId) || !text(r.copyNumber) ||
        !/^SC-[A-F0-9]{32}$/.test(r.secondChanceId) ||
        seen.has(r.secondChanceId)) throw Error('INVALID_SECOND_CHANCE_MACRO_RECIPIENT');
    seen.add(r.secondChanceId);
  }
  return Object.freeze({
    schemaVersion:'second-chance.macro-ack.v1',
    requested:request.count,
    inventorySource:request.inventorySource,
    accepted:false,
    allocated:0,
    inventoryChanged:false,
    reason:'ATOMIC_LEDGER_AND_MACRO_EXECUTION_NOT_CONNECTED'
  });
}
