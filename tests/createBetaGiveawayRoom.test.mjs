import test from 'node:test';
import assert from 'node:assert/strict';
import {createBetaGiveawayDraft} from '../scripts/create-beta-giveaway-room.mjs';
const edition={id:7,edition_number:1,edition_quantity:20000,album_title:'Beta Max',artist_name:'The LBC 7306',album_id:'album-beta'};
const draft={id:'draft-id',state:'draft',album_edition:7,offer_quantity:10,entry_capacity:10,distribution_type:'giveaway',price_cents:0,micro_selection:'common_sequential',macro_selection:'common',reservation_request:null,reserved_pairs:null,reservation_summary:null,offer_lines:null};
function fixture({editions=[edition],existing=[],name='ajine_nft_postgres'}={}){
 const calls=[];
 return {calls,async query(q,p){calls.push([q,p]);
 if(q.includes('current_database'))return {rows:[{name}]};
 if(q.includes('FROM public."Edition_Micro"'))return {rows:editions};
 if(q.startsWith('SELECT * FROM public."Arena_Rooms"'))return {rows:existing};
 if(q.startsWith('INSERT INTO public."Arena_Rooms"'))return {rows:[draft]};
 return {rows:[]};}};
}
test('dry run only reads target edition and room; no inventory or mint changes',async()=>{
 const db=fixture(),r=await createBetaGiveawayDraft(db);
 assert.equal(r.entryCapacity,10);assert.equal(r.offerQuantity,10);assert.equal(r.priceCents,0);assert.equal(r.mintAuthorized,false);assert.equal(r.globalMintSettingChanged,false);assert.equal(r.inventoryChanged,false);assert.equal(r.roomOpened,false);
 assert.ok(!db.calls.some(([q])=>q.startsWith('INSERT')));assert.equal(db.calls.at(-1)[0],'ROLLBACK');
});
test('apply creates exactly the 10-seat 10-copy giveaway draft',async()=>{
 const db=fixture(),r=await createBetaGiveawayDraft(db,{apply:true});
 assert.equal(r.created,true);assert.equal(r.roomId,draft.id);assert.equal(r.state,'draft');assert.equal(db.calls.at(-1)[0],'COMMIT');
 const writes=db.calls.filter(([q])=>q.startsWith('INSERT'));assert.equal(writes.length,1);assert.deepEqual(writes[0][1].slice(1),['BETA-GIVEAWAY-002',7,10]);assert.match(writes[0][0],/'giveaway',0/);
});
test('replay leaves an identical draft untouched',async()=>{
 const db=fixture({existing:[draft]}),r=await createBetaGiveawayDraft(db,{apply:true});
 assert.equal(r.replayed,true);assert.equal(r.created,false);assert.ok(!db.calls.some(([q])=>q.startsWith('INSERT')));
});
test('wrong database, ambiguous edition and existing live room fail closed',async()=>{
 for(const db of [fixture({name:'other'}),fixture({editions:[edition,edition]}),fixture({existing:[{...draft,state:'entry_open'}]})]){
  await assert.rejects(createBetaGiveawayDraft(db,{apply:true}));assert.equal(db.calls.at(-1)[0],'ROLLBACK');assert.ok(!db.calls.some(([q])=>q.startsWith('INSERT')));
 }
});
