import test from 'node:test';
import assert from 'node:assert/strict';
import {planArenaMicroRoom,postArenaMicroRoom} from '../server/arenaMicroRoomAccounting.mjs';
import {arenaMicroAlbumBackRule,postMicroStandard,readPostedMicroEdition} from '../server/microEditionV2.mjs';
import {prepareArenaEditionGathering} from '../server/arenaEditionAssembly.mjs';
import {buildNftGatheringBoard} from '../server/nftGatheringBoard.mjs';
const edition={editionId:2,editionNumber:2,quantity:10,firstCopy:101,lastCopy:110,backsideColor:'#AABBCC'};
const room={albumId:'ALBUM-BETA-share_123',manifestId:'pub_test',edition,capacity:3,ceiling:3,assignments:[{slotNumber:1,copyNumber:103,paid:true,orderId:'o1'},{slotNumber:2,copyNumber:101,paid:false,orderId:null},{slotNumber:3,copyNumber:102,paid:true,orderId:'o3'}],paidRows:[{slotNumber:1,copyNumber:103,orderId:'o1',registrationId:'51',verified:true,microEdition:edition},{slotNumber:3,copyNumber:102,orderId:'o3',registrationId:'52',verified:true,microEdition:edition}]};
test('room copy range is edition-bound; unsold positions reserved, not issued',()=>{
 const p=planArenaMicroRoom(room);assert.deepEqual([p.first,p.last,p.issued,p.reserved],[101,103,2,1]);assert.deepEqual(p.entries.map(a=>a.eventType),['arena_reserved','arena_issued','arena_issued']);
});
test('rejects crossed edition, duplicate, missing payment, prior overlap and mismatched registration',()=>{
 const variants=[{otherRoomCopies:1},{paidRows:room.paidRows.slice(0,1)},{assignments:room.assignments.map((a,i)=>i===0?{...a,copyNumber:111}:a)},{assignments:room.assignments.map((a,i)=>i===0?{...a,copyNumber:101}:a)},{paidRows:room.paidRows.map((r,i)=>i===0?{...r,microEdition:{...edition,editionId:3}}:r)}];
 for(const patch of variants)assert.throws(()=>planArenaMicroRoom({...room,...patch}),/ARENA_MICRO_/);
});
function fixture(){
 let inv=null,journal=[],ledger=[],copies=[],before;
 const db={query:async(sql,a=[])=>{
  if(sql==='BEGIN'){before=structuredClone({inv,journal,ledger,copies});return {rows:[]};}
  if(sql==='ROLLBACK'){({inv,journal,ledger,copies}=before);return {rows:[]};}
  if(sql==='COMMIT')return {rows:[]};
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('FROM public."Edition_Micro"'))return {rows:[{album_id:room.albumId,manifest_id:room.manifestId,room_first:101,room_last:103,campaign_ceiling:3,current_pool_size:3,release_type:'arena',edition_number:2,edition_quantity:10,first_copy_number:101,last_copy_number:110,backside_color:'#AABBCC'}]};
  if(sql.startsWith('SELECT * FROM public."Micro_Inventory"'))return {rows:inv?[{...inv}]:[]};
  if(sql.startsWith('SELECT (SELECT count'))return {rows:[{journal:journal.length,ledger:ledger.length,copies:copies.length}]};
  if(sql.startsWith('INSERT INTO public."Micro_Journal"')){journal.push({id:a[0],event_ref:a[2],event_type:a[3],source_channel:a[4],quantity:a[5],source_reference:a[6]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Ledger"')){ledger.push({journal_entry:a[2],account:a[4],debit_units:a[5],credit_units:a[6]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Copy_Log"')){copies.push({event_ref:a[2],copy_number:a[3],event_type:a[4],source_channel:a[5]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Inventory"')){inv={id:a[0],edition_quantity:a[2],available_copies:a[2],reserved_copies:0,issued_copies:0,held_copies:0};return {rows:[]};}
  if(sql.startsWith('SELECT account,sum')){const sums=new Map;for(const x of ledger){const y=sums.get(x.account)??{account:x.account,debits:0,credits:0};y.debits+=x.debit_units;y.credits+=x.credit_units;sums.set(x.account,y);}return {rows:[...sums.values()]};}
  if(sql.startsWith('SELECT count(*)::int AS n FROM (SELECT'))return {rows:[{n:journal.filter(j=>{const lines=ledger.filter(l=>l.journal_entry===j.id);return lines.reduce((s,l)=>s+l.debit_units,0)!==j.quantity||lines.reduce((s,l)=>s+l.credit_units,0)!==j.quantity;}).length}]};
  if(sql.startsWith('SELECT event_ref,copy_number'))return {rows:copies.filter(x=>a.length===2?x.copy_number===a[1]:x.copy_number>=a[1]&&x.copy_number<=a[2]).sort((a,b)=>a.copy_number-b.copy_number)};
  if(sql.startsWith('UPDATE public."Micro_Inventory"')){inv={...inv,available_copies:a[1],issued_copies:a[2],reserved_copies:a[3]};return {rows:[{...inv}]};}
  if(sql.startsWith('SELECT id,quantity'))return {rows:journal.filter(j=>j.event_ref===a[1])};
  if(sql.startsWith('SELECT account,debit_units'))return {rows:ledger.filter(l=>l.journal_entry===a[1])};
  if(sql==='BEGIN READ ONLY')return {rows:[]};
  throw Error('unexpected SQL: '+sql);
 },end:async()=>{}};
 return {db,state:()=>({inv,journal,ledger,copies})};
}
test('balanced opening and atomic room posting; rollback is default and retries do not double issue',async()=>{
 const f=fixture();const dry=await postArenaMicroRoom(f.db,{room});assert.equal(dry.rolledBack,true);assert.equal(f.state().inv,null);
 const env={AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'};
 const first=await postArenaMicroRoom(f.db,{room,dryRun:false,env});assert.equal(first.balanced,true);const s=f.state();
 assert.deepEqual([s.inv.available_copies,s.inv.issued_copies,s.inv.reserved_copies,s.journal.length,s.ledger.length,s.copies.length],[7,2,1,4,8,3]);
 assert.equal(s.ledger.reduce((n,l)=>n+l.debit_units-l.credit_units,0),0);
 const replay=await postArenaMicroRoom(f.db,{room,dryRun:false,env});assert.equal(replay.replayed,true);assert.equal(replay.inventoryChanged,false);assert.equal(f.state().journal.length,4);
 await assert.rejects(postArenaMicroRoom(f.db,{room:{...room,paidRows:room.paidRows.map((r,i)=>i? r:{...r,registrationId:'99'})},dryRun:false,env}),/COPY_LOG_CONFLICT/);
});
test('Arena cannot enter Standard issuance; Edition determines back color/quantity while configured rarity survives',async()=>{
 const ev={verified:true,source:'commercial-postgres-readback',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,albumId:room.albumId,registrationId:'51',copyNumber:'COPY-BETA-103',microEdition:edition,arena:{slotNumber:1}};
 await assert.rejects(postMicroStandard(ev,{connect:()=>{throw Error('UNEXPECTED_CONNECTION')}}),/ARENA_ROOM_POST_REQUIRED/);
 const s={...edition,copyNumber:103};
 const rule=arenaMicroAlbumBackRule(ev,s,[{album_id:room.albumId,enabled:true,start_copy:103,end_copy:103,rarity:'Rare'}]);
 assert.deepEqual([rule.edition,rule.edition_quantity,rule.background_color_hex,rule.rarity],['Edition II',10,'#AABBCC','Rare']);
 assert.throws(()=>arenaMicroAlbumBackRule(ev,s,[]),/RARITY_RULE_REQUIRED/);
 const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,microEdition:s,record:{registration_id:'51',album_id:room.albumId,album_copy_number:ev.copyNumber}}});
 assert.equal(board.groups.albumRarity.editionNumber.value,2);assert.equal(board.groups.albumRarity.editionLimit.value,10);
});

test('verified paid Arena copy can read its posted edition into Gathering Board; no mint or delivery is authorized',async()=>{
 const f=fixture();await postArenaMicroRoom(f.db,{room,dryRun:false,env:{AJINE_CONFIRM_ARENA_MICRO_ROOM:'YES'}});
 const ev={verified:true,source:'commercial-postgres-readback',registrationVerified:true,ownershipVerified:true,paymentRecordMatched:true,albumId:room.albumId,registrationId:'51',copyNumber:'COPY-BETA-103',microEdition:edition,arena:{slotNumber:1}};
 const readPosted=(e)=>readPostedMicroEdition(e,{connect:async()=>f.db});
 const g=await prepareArenaEditionGathering(ev,{readPosted});
 assert.equal(g.edition.editionId,2);assert.equal(g.board.groups.albumRarity.editionLimit.value,10);assert.equal(g.mintAuthorized,false);assert.equal(g.deliveryAuthorized,false);
 await assert.rejects(prepareArenaEditionGathering({...ev,copyNumber:'COPY-BETA-101'},{readPosted}),/MICRO_COPY_LOG_CONFLICT/);
});
