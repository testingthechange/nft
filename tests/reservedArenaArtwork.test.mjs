import test from 'node:test';
import assert from 'node:assert/strict';
import {readReservedArenaIssued} from '../server/reservedArenaIssuedEvidence.mjs';
import {assembleReservedArenaArtwork} from '../server/reservedArenaArtwork.mjs';
import {postMicroStandard,microAlbumBackRule} from '../server/microEditionV2.mjs';
const id='53a2bd80-ed63-4228-8c3d-46381943e937',room='d8f4980f-b35d-45b3-8e0f-20a17ad03001',serial='STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-006745451';
const e={verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId:'126',albumId:'ALBUM-BETA-share_930655',copyNumber:'COPY-BETA-55',registeredOwnerId:'user_Test',pricePaidCents:3500,orderNumber:'cs_test_Example',purchaseTransactionId:'pi_Test',microEdition:{arenaReservedClaimId:id,editionId:2,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#FFC23B'}};
const pair={reservationId:id,microCopyNumber:55,microRarity:'Rare',macroSerial:serial,macroRarity:'Common',macroCharacter:'AJINE-11',macroRelease:'GLOBAL-MACRO-I-SLOT-12'};
const issued={room_id:room,album_edition:2,copy_number:55,root_serial:serial,release_code:pair.macroRelease,character_code:pair.macroCharacter,rarity_tier:'Common',state:'issued',album_id:e.albumId,owner_ref:e.registeredOwnerId,price_cents:3500,stripe_session_id:e.orderNumber,transaction_ref:e.purchaseTransactionId,registration_id:'126',issued_at:new Date(),reserved_pairs:[pair],manifest_id:'manifest',release_type:'arena',edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,backside_color:'#FFC23B'};
const lines=(a,b)=>[{account:a,debit_units:1,credit_units:0},{account:b,debit_units:0,credit_units:1}];
const db=(override={})=>({end:async()=>{},query:async(sql,args)=>{
 if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
 if(sql==='BEGIN READ ONLY')return {rows:[]};
 if(sql.includes('FROM public."Edition_Micro"'))return {rows:[issued]};
 if(sql.includes('FROM ajine_private.arena_reserved_giveaway_checkout')){
  assert.match(sql,/h.verified_at IS NOT NULL/);
  assert.match(sql,/h.issued_at IS NOT NULL/);
  assert.match(sql,/r.distribution_type='giveaway'/);
  return {rows:[{...issued,album_id:'ALBUM-BETA-share_899098',price_cents:0,transaction_ref:'GIVEAWAY-'+id,...override}]};
 }
 if(sql.includes('FROM ajine_private.arena_reserved_claim_checkout'))return {rows:[{...issued,...override}]};
 if(sql.includes('FROM public."Micro_Journal"'))return {rows:[{id:args[2]}]};
 if(sql.includes('FROM public."Micro_Ledger"'))return {rows:args[1]==='arena_room_reserved'?lines('reserved','available'):lines('issued','reserved')};
 if(sql.includes('collection1_inventory_journal'))return {rows:lines('PRINTED_CARDS','INVENTORY_ASSET').map(x=>({...x,card_serial_id:x.account==='INVENTORY_ASSET'?serial:null,release_code:pair.macroRelease,character_code:pair.macroCharacter,rarity_tier:'Common'}))};
 throw Error('Unexpected or mutating SQL: '+sql);
}});
test('existing issued pair read-only, identity mismatch blocked',async()=>{
 const r=await readReservedArenaIssued(db(),e);
 assert.equal(r.root.cardSerialId,serial);
 assert.equal(r.microRarity,'Rare');
 await assert.rejects(readReservedArenaIssued(db({copy_number:56}),e),/ISSUANCE_MISMATCH/);
 await assert.rejects(readReservedArenaIssued(db({reserved_pairs:[{...pair,macroSerial:'other'}]}),e),/PAIR_MISMATCH/);
});
test('album back reuses posted Micro and sealed rarity without posting again',async()=>{
 const s=await postMicroStandard(e,{connect:async()=>db()});
 assert.equal(s.copyNumber,55);
 assert.equal(microAlbumBackRule(e,s).rarity,'Rare');
 assert.equal(microAlbumBackRule(e,s).background_color_hex,'#FFC23B');
});
test('assembly delivers the same reserved serial, not a new draw',async()=>{
 const events=[];
 const product={collectionCode:'STREET-PHARAOHS',releaseCode:pair.macroRelease,characterCode:pair.macroCharacter,rarityTier:'Common',cardSerialId:serial};
 const a={cardSerialId:serial,characterCode:pair.macroCharacter,frontArtwork:'front',backArtwork:'back',frontBytes:Buffer.from('front'),backBytes:Buffer.from('back'),frontSha256:'f',backSha256:'b',pairSha256:'pair'};
 const args={registrationId:'126',verify:async()=>e,receive:async()=>({verified:true,record:{registration_id:'126'}}),
 resolve:async(_,root)=>{assert.equal(root.cardSerialId,serial);events.push('existing');return {product,artwork:a}},
 assemble:async(_,x)=>{assert.equal(x.confirmedAssignment.assignmentRef,serial);events.push('assemble');return {registryVerified:true,registrationId:'126',assignmentRef:serial}},
 albumBack:async()=>{events.push('back');return {stored:true,registrationMatched:true}},
 image:(b,sha)=>({bytes:b.toString(),sha}),project:async(p)=>{assert.equal(p.serial,serial);assert.equal(p.copy_number,e.copyNumber);events.push('project');return {delivered:true,registrationId:'126',serial}}};
 assert.deepEqual(await assembleReservedArenaArtwork(db(),args),{registrationId:'126',copyNumber:e.copyNumber,albumBack:true,mysteryFront:true,mysteryBack:true,inventoryChanged:false,mintAuthorized:false});
 assert.deepEqual(events,['existing','assemble','back','project']);
});

test('verified free claim reuses the issued pair and requires exact receipt, owner and print',async()=>{
 const gift={...e,albumId:'ALBUM-BETA-share_899098',pricePaidCents:0,purchaseTransactionId:'GIVEAWAY-'+id};
 assert.equal((await readReservedArenaIssued(db(),gift)).root.cardSerialId,serial);
 for(const change of [{pricePaidCents:1},{albumId:e.albumId},{purchaseTransactionId:'GIVEAWAY-other'}]){
  await assert.rejects(readReservedArenaIssued(db(),{...gift,...change}),/EVIDENCE_REQUIRED/);
 }
 for(const change of [{owner_ref:'user_other'},{registration_id:'999'},{stripe_session_id:'cs_test_other'},{root_serial:'other'}]){
  await assert.rejects(readReservedArenaIssued(db(change),gift),/MISMATCH/);
 }
});
