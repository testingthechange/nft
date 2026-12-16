import test from 'node:test';
import assert from 'node:assert/strict';
import {SANDBOX_REPAIR as s} from '../server/repairSandboxDilutionMetadata.mjs';
import {buildExistingSandboxMockInventory,runExistingSandboxMockPull} from '../server/macro/mockExistingSandboxPull.mjs';
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const expected={'Legendary':1,'Ultra Rare':4,'Medium Rare':10,'Rare':25,'Uncommon':60};
function fixture(){
 const confirmation={allocation_status:'confirmed',macro_transfer_ref:s.eventId,scheduler_enabled:false,
  confirmed_inventory_qty:100,requested_inventory_qty:100,posted_quantity:100,journal_lines:7,common_credits:100,destination_debits:100,historical_lineage_rows:0};
 const releases=Object.entries(expected).map(([rarity,quantity],i)=>{
  const character_code='SBX-0'+(i+1),release_code=character_code+'-R1',prefix=s.collectionCode+'-'+release_code;
  return {release_id:uuid(i+1),release_code,character_code,collection_rarity:rarity,rarity_tier:rarity,quantity,supply_quantity:quantity,
   collection_serial_prefix:prefix,collection_serial_first:prefix+'-000000001',collection_serial_last:prefix+'-'+String(quantity).padStart(9,'0'),collection_serial_count:quantity,
   release_artwork:uuid(i+10),front_artwork:uuid(i+10),back_artwork:uuid(i+20),front_type:'image/png',back_type:'image/jpeg',front_bytes:'123',back_bytes:'456',
   status:'draft',distribution_enabled:false,collection_distribution_enabled:false,reserved_count:0,confirmed_count:0};
 });
 return {confirmation,releases};
}
test('read-only mock pull resolves all existing destination serials and front/back references with Common intake',async()=>{
 const state=fixture(),before=structuredClone(state);
 const cards=buildExistingSandboxMockInventory(state);
 assert.equal(cards.length,100);
 assert.ok(cards.every(c=>c.rarity==='Common'&&c.frontArtwork&&c.backArtwork));
 const result=await runExistingSandboxMockPull(state,{random:()=>0});
 assert.deepEqual(result.rarityCounts,expected);
 assert.equal(result.uniqueDestinationSerials,100);
 assert.equal(result.artworkPairsReturned,100);
 assert.equal(result.mockCommonPull,10);
 assert.equal(result.mockNormalPull,90);
 assert.equal(result.replayVerified,true);
 assert.equal(result.overdrawRejected,true);
 assert.equal(result.additionalMacroUnits,0);
 assert.equal(result.productionPullVerified,false);
 assert.equal(result.historicalSourceLineageVerified,false);
 assert.equal(result.issued,false);
 assert.equal(result.inventoryChanged,false);
 assert.deepEqual(state,before);
});
test('rejects incomplete metadata, incorrect serial counts, or stock which is already live',()=>{
 const cases=[
  [f=>f.releases[0].release_artwork=null,/ARTWORK_OR_SERIAL/],
  [f=>f.releases[0].back_artwork=null,/ARTWORK_OR_SERIAL/],
  [f=>f.releases[0].collection_serial_count=2,/ARTWORK_OR_SERIAL/],
  [f=>f.releases[0].collection_serial_last+='1',/ARTWORK_OR_SERIAL/],
  [f=>f.releases[0].reserved_count=1,/ARTWORK_OR_SERIAL/],
  [f=>f.releases[0].distribution_enabled=true,/ARTWORK_OR_SERIAL/],
  [f=>f.releases.pop(),/RELEASE_SET/],
  [f=>f.confirmation.common_credits=200,/JOURNAL_OR_SCOPE/],
  [f=>f.confirmation.historical_lineage_rows=1,/JOURNAL_OR_SCOPE/],
 ];
 for(const [mutate,err] of cases){const f=fixture();mutate(f);assert.throws(()=>buildExistingSandboxMockInventory(f),err);}
});
