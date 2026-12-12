// Arena drop -> Second Chance loser allocation rule.
// Pure proposal only. No DB writes, mint, card draw, or automatic activation.
// Caller MUST seal selected Second Chance IDs in an atomic ledger before issuing them.
import {createHmac} from 'node:crypto';

const validId = s => typeof s === 'string' && s.trim().length > 0 && s.length <= 200;
const digest = (key, message) => createHmac('sha256',key).update(message).digest('hex').toUpperCase();

export function proposeArenaSecondChanceAllocation({campaignId,dropExecutionId,seats,distributionPercentage,secret}) {
  if (!validId(String(campaignId??'')) || !validId(dropExecutionId) ||
      !Array.isArray(seats) || !Number.isSafeInteger(distributionPercentage * 100) ||
      distributionPercentage < 0 || distributionPercentage > 100 ||
      typeof secret !== 'string' || secret.length < 32)
    throw Error('SECOND_CHANCE_INPUT_INVALID');
  const seenSeat = new Set(), seenRegistration = new Set();
  const canonical = seats.map(s => {
    if (!Number.isSafeInteger(s.seatNumber) || s.seatNumber < 1 ||
        !validId(s.registrationId) || !validId(s.albumId) || !validId(s.copyNumber) ||
        s.resultsFinalized !== true || typeof s.microWon !== 'boolean' ||
        typeof s.macroWon !== 'boolean' ||
        seenSeat.has(s.seatNumber) || seenRegistration.has(s.registrationId))
      throw Error('SECOND_CHANCE_SEAT_NOT_FINAL_OR_DUPLICATE');
    seenSeat.add(s.seatNumber);
    seenRegistration.add(s.registrationId);
    return {seatNumber:s.seatNumber,registrationId:s.registrationId,
      albumId:s.albumId,copyNumber:s.copyNumber,
      microWon:s.microWon,macroWon:s.macroWon};
  });
  const losers = canonical.filter(s => !s.microWon && !s.macroWon);
  // The percentage applies only to confirmed double losers, never all seats.
  const count = Math.floor(losers.length * distributionPercentage / 100 + 1e-9);
  const ranked = losers.map(s => ({
    ...s,
    score:digest(secret,JSON.stringify(['select-v1',String(campaignId),dropExecutionId,s.registrationId,s.seatNumber]))
  })).sort((a,b)=>a.score.localeCompare(b.score));
  const selected = ranked.slice(0,count).map(s=>({
    seatNumber:s.seatNumber,registrationId:s.registrationId,
    albumId:s.albumId,copyNumber:s.copyNumber,
    proposedSecondChanceId:'SC-'+digest(secret,JSON.stringify(['id-v1',String(campaignId),dropExecutionId,s.registrationId,s.seatNumber])).slice(0,32)
  })).sort((a,b)=>a.seatNumber-b.seatNumber);
  return Object.freeze({
    schemaVersion:'arena.second-chance.proposal.v1',
    campaignId,dropExecutionId,
    status:'pending_atomic_ledger_persistence',
    totalSeats:canonical.length,
    winners:canonical.length-losers.length,
    eligibleLosers:losers.length,
    secondChancePercentage:distributionPercentage,
    secondChanceSelected:selected.length,
    losersWithoutSecondChance:losers.length-selected.length,
    selections:selected,
    assigned:false,
    issued:false,
    inventoryChanged:false
  });
}
