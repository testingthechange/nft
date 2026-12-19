import test from 'node:test';
import assert from 'node:assert/strict';
import {postMicroStandard,readPostedMicroEdition,microAlbumBackRule,publicMicroEdition} from '../server/microEditionV2.mjs';
import {readStandardRegistrationEligibility,readStandardMintCandidates,arenaStandardExactEligibility} from '../server/standardReleaseAdmission.mjs';
const id='bbbbbbbb-bbbb-bbbb-bbbb-000000000001';
const e={verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId:'101',albumId:'ALBUM-BETA-share_930655',copyNumber:'COPY-BETA-52',registeredOwnerId:'user_test',pricePaidCents:999,microEdition:{editionId:2,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB',arenaStandardHoldId:id}};
const edition={album_id:e.albumId,manifest_id:'manifest',release_type:'arena',edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,backside_color:'#E5E7EB'};
const hold={id,album_edition:2,album_id:e.albumId,manifest_id:'manifest',owner_ref:e.registeredOwnerId,price_cents:999,copy_number:52,status:'issued',registration_id:'101',stripe_session_id:'cs_test_101'};
const ref=action=>'arena-standard:'+id+':'+action+':micro';
const events=[{album_edition:2,copy_number:52,event_type:'arena_standard_held',event_ref:ref('hold'),source_channel:'arena_standard',recorded_at:'2026-12-19T00:00:00.000Z'},{album_edition:2,copy_number:52,event_type:'arena_standard_issued',event_ref:ref('issue'),source_channel:'arena_standard',recorded_at:'2026-12-19T00:00:01.000Z'}];
const journal=[{id:'hold-journal',quantity:1,event_type:'arena_standard_held',source_reference:'arena-standard:'+id,source_channel:'arena_standard'},{id:'issue-journal',quantity:1,event_type:'arena_standard_issued',source_reference:'commercial_sandbox_registration:101',source_channel:'arena_standard'}];
const ledger=(from,to)=>[{account:from,debit_units:0,credit_units:1},{account:to,debit_units:1,credit_units:0}];
function fixture(options={}){
 const queries=[];
 return {queries,connect:async()=>({end:async()=>{},query:async(sql,a=[])=>{
  queries.push(sql);
  if(sql==='BEGIN READ ONLY')return {rows:[]};
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('FROM public."Edition_Micro"'))return {rows:[edition]};
  if(sql.includes('arena_standard_checkout_holds'))return {rows:[options.hold??hold]};
  if(sql.includes('"Micro_Copy_Log"'))return {rows:options.events??events};
  if(sql.includes('"Micro_Journal"'))return {rows:[a[1]===ref('hold')?journal[0]:options.journal??journal[1]]};
  if(sql.includes('"Micro_Ledger"'))return {rows:a[1]==='hold-journal'?ledger('available','held'):options.ledger??ledger('held','issued')};
  throw Error('unexpected SQL: '+sql);
 }})};
}
test('preprint verifies the exact issued checkout read-only, including the held-to-issued postings',async()=>{
 const f=fixture();
 const result=await postMicroStandard(e,{connect:f.connect});
 assert.equal(result.copyNumber,52);
 assert.equal(microAlbumBackRule(e,result).rarity,'Common');
 assert.equal(publicMicroEdition(result).arenaStandardHoldId,undefined);
 await readPostedMicroEdition(e,{connect:f.connect});
 assert.equal(f.queries.filter(q=>/INSERT|UPDATE|DELETE|FOR UPDATE/.test(q)).length,0);
 assert.equal(f.queries.filter(q=>q==='BEGIN READ ONLY').length,2);
});
test('held/unmatched ownership or wrong registration cannot preprint',async()=>{
 for(const patch of [{status:'held'},{registration_id:'102'},{owner_ref:'user_other'},{copy_number:53},{price_cents:1},{manifest_id:'other'}]){
  const f=fixture({hold:{...hold,...patch}});
  await assert.rejects(postMicroStandard(e,{connect:f.connect}),/ISSUANCE_REQUIRED/);
 }
});
test('missing or conflicting journal / ledger blocks the assembly',async()=>{
 for(const [options,pattern] of [[{events:[events[0]]},/COPY_LOG_CONFLICT/],[{journal:{...journal[1],source_reference:'other'}},/JOURNAL_CONFLICT/],[{ledger:ledger('available','issued')},/LEDGER_CONFLICT/]]){
  const f=fixture(options);await assert.rejects(postMicroStandard(e,{connect:f.connect}),pattern);
 }
});
test('tagged issue must be verified and never becomes a standalone Standard issue',async()=>{
 const f=fixture();
 await assert.rejects(postMicroStandard({...e,verified:false},{connect:f.connect}),/UNVERIFIED/);
 await assert.rejects(postMicroStandard({...e,copyNumber:'COPY-BETA-77'},{connect:f.connect}),/ISSUANCE_REQUIRED/);
});
test('new admission uses exact commercial hold, not legacy room range; off switch blocks it',async()=>{
 let calls=0;
 const db={query:async(sql)=>{calls++;if(calls===1)return {rows:[{release_type:'arena',exact_arena_standard:true}]};
 assert.match(sql,/ajine_arena_standard_authority_holds/);assert.match(sql,/h.status='issued'/);
 assert.doesNotMatch(sql,/l.closed|l.ceiling/);return {rows:[{id:101}]};}};
 assert.equal(await readStandardRegistrationEligibility(db,{registrationId:'101',env:{AJINE_ARENA_STANDARD_PERPETUAL_ENABLED:'true'}}),true);
 calls=0;assert.equal(await readStandardRegistrationEligibility(db,{registrationId:'101',env:{}}),false);assert.equal(calls,1);
});
test('candidate sweep preserves existing modes and adds exact only with feature enabled',async()=>{
 let calls=0;
 const db={query:async(sql)=>{calls++;if(calls===3){assert.ok(sql.includes(arenaStandardExactEligibility));return {rows:[{id:'101',edition_v2:true}]};}return {rows:[{id:String(40+calls)}]};}};
 const r=await readStandardMintCandidates(db,'33',{env:{AJINE_ARENA_STANDARD_PERPETUAL_ENABLED:'true'}});
 assert.deepEqual(r.rows.map(x=>x.id),['41','42','101']);
});

test('recognized copy passes exact issued preprint and is labeled Rare without changing standalone Standard',async()=>{
 const rare={...e,copyNumber:'COPY-BETA-77'};
 const f=fixture({hold:{...hold,copy_number:77},events:events.map(x=>({...x,copy_number:77}))});
 const s=await postMicroStandard(rare,{connect:f.connect});
 assert.equal(s.copyNumber,77);
 assert.equal(microAlbumBackRule(rare,s).rarity,'Rare');
 const {arenaStandardHoldId,...standalone}=s;
 assert.equal(microAlbumBackRule(rare,standalone).rarity,'Common');
 assert.equal(f.queries.filter(q=>/INSERT|UPDATE|DELETE|FOR UPDATE/.test(q)).length,0);
});
