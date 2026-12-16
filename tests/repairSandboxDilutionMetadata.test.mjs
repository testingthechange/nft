import test from 'node:test';
import assert from 'node:assert/strict';
import {SANDBOX_REPAIR as s,planSandboxDilutionMetadata as plan} from '../server/repairSandboxDilutionMetadata.mjs';

const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function fixture(){
 const request={id:2,request_code:s.requestCode,edition_code:'GLOBAL-MACRO-I',rarity_tier:'Common',collection_code:s.collectionCode,
  source_collection_code:s.sourceCollection,allocation_status:'confirmed',requested_inventory_qty:'100',confirmed_inventory_qty:'100',
  macro_transfer_ref:s.eventId,executed_at:'2026-12-13T16:49:05Z',scheduler_enabled:false,master_collection:uuid(99)};
 const batch={event_id:s.eventId,collection_code:s.collectionCode,quantity:'100'};
 const releases=['Legendary','Ultra Rare','Medium Rare','Rare','Uncommon'].map((rarity,i)=>{
  const code='SBX-0'+(i+1),quantity=[1,4,10,25,60][i];
  return {release_id:uuid(i+1),release_code:code+'-R1',character_code:code,collection_code:s.collectionCode,collection_id:request.master_collection,
   collection_distribution_enabled:false,rarity_tier:rarity,collection_rarity:rarity,status:'draft',distribution_enabled:false,
   quantity:String(quantity),lifetime_max_supply:String(quantity),supply_quantity:String(quantity),reserved_count:'0',confirmed_count:'0',
   front_artwork:uuid(i+10),back_artwork:uuid(i+20),front_type:'image/png',back_type:'image/jpeg',front_bytes:'1000',back_bytes:'2000',
   release_artwork:null,collection_serial_prefix:null,collection_serial_first:null,collection_serial_last:null,collection_serial_count:null};
 });
 const base={accounting_scope:'legacy_macro_supply',event_type:'DILUTION_CONFIRMED',source_reference:s.eventId};
 const journal=releases.map(r=>({...base,account_code:'DILUTION_DESTINATION',collection_code:s.collectionCode,release_ref:r.release_id,
  character_code:r.character_code,rarity_tier:r.rarity_tier,debit_units:r.quantity,credit_units:'0'}));
 for(let i=30;i<32;i++)journal.push({...base,account_code:'DILUTION_SOURCE',collection_code:s.sourceCollection,release_ref:uuid(i),rarity_tier:'Common',debit_units:'0',credit_units:'50'});
 return {request,batch,releases,journal,serialLogCount:0,submissionCount:0};
}
test('repair declares only five existing destination ranges, totaling the already confirmed 100 units',()=>{
 const f=fixture(),before=structuredClone(f),p=plan(f);
 assert.equal(p.length,5);
 assert.equal(p.reduce((sum,r)=>sum+r.quantity,0),100);
 assert.equal(new Set(p.map(r=>r.prefix)).size,5);
 assert.equal(p[4].last,'SANDBOX-PHARAOHS-SBX-05-R1-000000060');
 assert.ok(p.every(r=>r.needsUpdate));
 assert.deepEqual(f,before);
 assert.ok(p.every(r=>!('sourceSerial' in r)));
});
test('rerunning after successful repair is a no-op',()=>{
 const f=fixture(),p=plan(f);
 for(const r of f.releases){
  const v=p.find(x=>x.releaseId===r.release_id);
  Object.assign(r,{release_artwork:v.frontArtwork,collection_serial_prefix:v.prefix,collection_serial_first:v.first,collection_serial_last:v.last,collection_serial_count:String(v.quantity)});
 }
 assert.deepEqual(plan(f),p.map(v=>({...v,needsUpdate:false})));
});
test('refuses to repair a new or unbalanced request, missing stock, missing art, conflict or active release',()=>{
 const cases=[
  [f=>f.request.allocation_status='draft',/CONFIRMED_SANDBOX_REQUEST/],
  [f=>f.request.confirmed_inventory_qty='0',/CONFIRMED_SANDBOX_REQUEST/],
  [f=>f.batch.quantity='101',/SANDBOX_BATCH/],
  [f=>f.journal[0].debit_units='2',/JOURNAL_NOT_RECONCILED/],
  [f=>f.releases[0].supply_quantity='2',/RELEASE_OR_ARTWORK/],
  [f=>f.releases[0].front_artwork=null,/RELEASE_OR_ARTWORK/],
  [f=>f.releases[0].back_bytes='0',/RELEASE_OR_ARTWORK/],
  [f=>f.releases[0].release_artwork=uuid(89),/ARTWORK_CONFLICT/],
  [f=>f.releases[0].collection_serial_first='unrecognized',/SERIAL_RANGE_CONFLICT/],
  [f=>f.releases[0].distribution_enabled=true,/RELEASE_OR_ARTWORK/],
  [f=>f.serialLogCount=1,/LINEAGE_REQUIRES_REVIEW/],
  [f=>f.submissionCount=1,/LINEAGE_REQUIRES_REVIEW/],
 ];
 for(const [mutate,err] of cases){const f=fixture();mutate(f);assert.throws(()=>plan(f),err);}
});
