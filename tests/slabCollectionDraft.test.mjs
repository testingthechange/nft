import test from 'node:test';
import assert from 'node:assert/strict';
import {SLAB_COLLECTION as p,slabCollectionBlueprint,assertSlabDraft} from '../server/slabCollectionDraft.mjs';
import {characterView,characterPageLayout} from '../server/masterCharacterPageLayout.mjs';
function state(){
 const collection={id:'slab-id',collection_code:'SLAB',collection_name:'Slab',status:'draft',distribution_enabled:false,activation_at:null};
 const characters=slabCollectionBlueprint().map((x,i)=>({id:i+1,character_code:x.code,character_name:x.name,rarity_tier:x.rarity,edition_limit:x.quantity,status:'draft',master_collection:collection.id,artwork:null}));
 const releases=slabCollectionBlueprint().map((x,i)=>({id:'r-'+i,release_code:x.releaseCode,release_name:x.name,character:i+1,rarity_tier:x.rarity,lifetime_max_supply:x.quantity,status:'draft',distribution_enabled:false,release_type:'original',distribution_weight:0,activation_at:null}));
 const request={request_code:p.requestCode,collection_code:p.code,master_collection:collection.id,source_collection_code:p.source,edition_code:p.edition,rarity_tier:'Common',
  requested_inventory_qty:'500',confirmed_inventory_qty:'0',allocation_status:'draft',scheduler_enabled:false,executed_at:null,scheduled_injection_at:null,macro_transfer_ref:null};
 return {collection,characters,releases,request};
}
test('Slab has exactly three unique rarities and 500 declared units, not inventory',()=>{
 const plan=slabCollectionBlueprint();
 assert.deepEqual(plan.map(x=>[x.rarity,x.quantity]),[['Legendary',5],['Rare',95],['Uncommon',400]]);
 assert.equal(plan.reduce((n,x)=>n+x.quantity,0),500);
 assert.equal(new Set(plan.map(x=>x.releaseCode)).size,3);
 assert.equal(assertSlabDraft(state()),true);
});
test('draft verification preserves existing artwork and rejects quantity drift, activation, submission or duplicate rows',()=>{
 const f=state();f.characters[0].artwork='uploaded-artwork';assert.equal(assertSlabDraft(f),true);
 for(const mutate of [
  f=>f.request.allocation_status='serial_submitted',
  f=>f.request.confirmed_inventory_qty=500,
  f=>f.request.scheduler_enabled=true,
  f=>f.releases[0].distribution_enabled=true,
  f=>f.releases[1].lifetime_max_supply=94,
  f=>f.characters.push(f.characters[0]),
 ]){const f=state();mutate(f);assert.throws(()=>assertSlabDraft(f),/SLAB_/);}
});
test('Slab has its own filtered editable character page without a separate character table',()=>{
 const view=characterView({collection_code:p.code,collection_name:p.name});
 assert.equal(view.bookmark,'Collection 3 — Slab');
 assert.deepEqual(view.filter,{master_collection:{collection_code:{_eq:'SLAB'}}});
 assert.ok(characterPageLayout().layout_query.tabular.fields.includes('custom_back_artwork'));
});
