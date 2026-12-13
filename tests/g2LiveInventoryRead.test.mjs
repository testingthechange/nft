import test from 'node:test';
import assert from 'node:assert/strict';
import {readG2LiveInventory} from '../server/g2LiveInventoryRead.mjs';
function fixture({active=false}={}){
 const queries=[],lifecycle=[];
 const client={
  async query(sql,args){
   queries.push({sql,args});
   if(sql==='BEGIN READ ONLY'||sql==='ROLLBACK')return {rows:[]};
   if(sql.includes('current_database()'))return {rows:[{name:'ajine_nft_postgres'}]};
   if(sql.includes('macro_edition_budget'))return {rows:[{edition_code:'GLOBAL-MACRO-I',lifetime_max_supply:'40000000',distribution_enabled:active}]};
   if(sql.includes('mystery_release_supply'))return {rows:[{release_id:'r',edition_code:'GLOBAL-MACRO-I',rarity_tier:'Common',lifetime_max_supply:'100',reserved_count:'0',confirmed_count:'0'}]};
   throw Error('UNEXPECTED_QUERY');
  },
  async end(){lifecycle.push('end');}
 };
 const readers=[
  async()=>JSON.stringify({schemaVersion:'mystery.collections.v1',collections:[{id:1,collection_code:'LIVE',status:'active',distribution_enabled:true,activation_at:'2026-01-01T00:00:00Z'}]}),
  async()=>JSON.stringify({schemaVersion:'mystery.characters.v1',characters:[{id:2,master_collection:1}]}),
  async()=>JSON.stringify({schemaVersion:'mystery.releases.v1',releases:[{id:'r',character:2,status:'active',distribution_enabled:true,distribution_weight:1,activation_at:'2026-01-01T00:00:00Z',album_scope:'all',rarity_tier:'Common'}]})
 ];
 return {queries,lifecycle,opts:{databaseUrl:'test',token:'test',now:Date.parse('2026-12-12T12:00:00Z'),connect:async()=>client,readers}};
}
test('G2 live read respects disabled edition',async()=>{const f=fixture();const out=await readG2LiveInventory(f.opts);assert.deepEqual(out.candidates,[]);assert.equal(out.inventoryChanged,false);assert.equal(out.reservationAuthorized,false);assert.equal(f.queries[0].sql,'BEGIN READ ONLY');assert.equal(f.queries.at(-1).sql,'ROLLBACK');assert.deepEqual(f.lifecycle,['end']);});
test('G2 live read gathers eligible snapshot when active',async()=>{const f=fixture({active:true});const out=await readG2LiveInventory(f.opts);assert.deepEqual(out.candidates,[{releaseId:'r',rarityTier:'Common',weight:1,available:100}]);assert.equal(f.queries.at(-1).sql,'ROLLBACK');});
test('G2 live read rejects malformed schema before opening database',async()=>{const f=fixture();f.opts.readers[0]=async()=>JSON.stringify({schemaVersion:'bad',collections:[]});await assert.rejects(readG2LiveInventory(f.opts),/G2_MASTER_SCHEMA_MISMATCH/);assert.equal(f.queries.length,0);});
test('G2 live read fails wrong database and rolls back',async()=>{const f=fixture();f.opts.connect=async()=>({query:async(sql)=>{f.queries.push({sql});return {rows:[{name:'wrong'}]};},end:async()=>f.lifecycle.push('end')});await assert.rejects(readG2LiveInventory(f.opts),/G2_WRONG_DATABASE/);assert.equal(f.queries.at(-1).sql,'ROLLBACK');assert.deepEqual(f.lifecycle,['end']);});
