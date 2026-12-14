/**
 * Phase 1 Macro generator — Collection 1 source only.
 *
 * This component selects a candidate card serial from Collection 1's verified
 * serial ranges. It has no Edition, Directus, Macro v1, dilution, Second Chance,
 * NFT, Journal, or Cereal dependency.
 *
 * Until the Inventory Journal / durable consumption control is implemented,
 * this is selection-only: it cannot authorize a physical print or consume stock.
 */
import {randomInt} from 'node:crypto';

const COLLECTION='STREET-PHARAOHS';
const uuidLike=v=>typeof v==='string'&&v.length>0;
const positive=v=>Number.isSafeInteger(v)&&v>0;

export function createCollection1MacroGenerator({
  readCollection1Ranges,
  random= max=>randomInt(max)
}={}){
  if(typeof readCollection1Ranges!=='function')throw Error('COLLECTION1_RANGE_READER_REQUIRED');
  if(typeof random!=='function')throw Error('RANDOM_SOURCE_REQUIRED');

  return async function selectCollection1PrintCandidate(){
    const snapshot=await readCollection1Ranges();
    if(snapshot?.collectionCode!==COLLECTION)throw Error('MACRO_COLLECTION1_ONLY');
    if(snapshot?.verified!==true)throw Error('COLLECTION1_SERIAL_RANGES_NOT_VERIFIED');
    if(snapshot?.distributionEnabled!==false)throw Error('COLLECTION1_DISTRIBUTION_STATE_UNEXPECTED');
    if(!Array.isArray(snapshot.releases)||snapshot.releases.length!==13)throw Error('COLLECTION1_RELEASE_SET_INVALID');

    const seen=new Set();
    let total=0;
    const eligible=[];
    for(const row of snapshot.releases){
      if(!uuidLike(row.releaseCode)||seen.has(row.releaseCode))throw Error('DUPLICATE_OR_MISSING_RELEASE_CODE');
      seen.add(row.releaseCode);
      if(!positive(row.availableCount)||!positive(row.firstSequence)||!positive(row.lastSequence)||
        row.lastSequence-row.firstSequence+1!==row.totalCount||
        row.availableCount>row.totalCount)throw Error('INVALID_COLLECTION1_RANGE');
      if(!uuidLike(row.rarityTier)||!uuidLike(row.characterCode))throw Error('COLLECTION1_CARD_IDENTITY_REQUIRED');
      total+=row.availableCount;
      eligible.push(row);
    }
    if(!Number.isSafeInteger(total)||total<1||total>40_000_000)throw Error('COLLECTION1_CAPACITY_EXCEEDED');
    const ticket=random(total);
    if(!Number.isSafeInteger(ticket)||ticket<0||ticket>=total)throw Error('INVALID_RANDOM_TICKET');
    let offset=ticket;
    for(const row of eligible){
      if(offset<row.availableCount){
        const sequence=row.firstSequence+offset;
        return Object.freeze({
          schemaVersion:'block1.macro.candidate.v1',
          collectionCode:COLLECTION,
          releaseCode:row.releaseCode,
          characterCode:row.characterCode,
          rarityTier:row.rarityTier,
          cardSerialId:row.serialPrefix+'-'+String(sequence).padStart(9,'0'),
          inventorySnapshotId:snapshot.snapshotId,
          selectionOnly:true,
          printAuthorized:false,
          inventoryChanged:false
        });
      }
      offset-=row.availableCount;
    }
    throw Error('COLLECTION1_SELECTION_INVARIANT');
  };
}
