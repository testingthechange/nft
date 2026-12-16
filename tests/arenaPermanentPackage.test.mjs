import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildArenaPermanentPackage,deliverArenaPermanentPackage,readArenaPermanentPackage} from '../server/arenaPermanentPackage.mjs';
import {persistPermanentArtifactProjection} from '../server/permanentArtifactProjection.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex');
const front=Buffer.from([255,216,255,1,2,3]),back=Buffer.from([137,80,78,71,13,10,26,10,4]);
const po='arena-po-'+'a'.repeat(64),albumId='ALBUM-BETA-share_123';
const edition={editionId:1,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'};
const e={verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId:'51',albumId,copyNumber:'COPY-BETA-9',microEdition:edition,arena:{slotNumber:10,manifestId:'pub_test',roomCapacity:50,roomCeiling:50,purchaseOrderId:po}};
function card(n,collection='STREET-PHARAOHS'){
 const code=collection==='SLAB'?'SLAB-01-R1':'GLOBAL-MACRO-I-SLOT-12';
 return {serial:collection+'-'+code+'-'+String(n).padStart(9,'0'),rootSerial:'STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-'+String(n).padStart(9,'0'),requestId:'req-'+n,transactionId:'tx-'+n,collectionCode:collection,releaseCode:code,characterCode:collection==='SLAB'?'SLAB-01':'AJINE-12',rarityTier:collection==='SLAB'?'Legendary':'Common',macroIntakeRarity:'Common',frontArtwork:'front',backArtwork:'back',pairSha256:sha('pair'+n),frontSha256:sha(front),backSha256:sha(back)};
}
const primary=card(1),bonus=card(2,'SLAB'),secondChanceSerial='SC-'+'B'.repeat(64);
const macroProduct={confirmed:true,purchaseOrderId:po,registrationId:e.registrationId,albumId,copyNumber:e.copyNumber,assignmentRef:primary.serial,primary,secondChance:{secondChanceSerial,bonus}};
function fixture({paired=true,badJournal=false,badArtwork=false,missingProjection=false}={}){
 const cards=[primary,bonus],calls=[],writes=[];
 const p={...macroProduct,secondChance:paired?macroProduct.secondChance:null};
 const gather=async()=>({edition:{...edition,copyNumber:9},macroProduct:p});
 const resolve=async(_,root)=>{
  const c=cards.find(i=>i.rootSerial===root.cardSerialId);
  return {product:{...c,cardSerialId:c.serial},artwork:{...c,cardSerialId:c.serial,frontBytes:badArtwork?Buffer.from('bad'):front,backBytes:back}};
 };
 const registry={album_id:albumId,copy_number:e.copyNumber,assignment_ref:primary.serial,release_code:primary.releaseCode,character_code:primary.characterCode,rarity_tier:primary.rarityTier,artwork_pair_sha256:primary.pairSha256,front_sha256:primary.frontSha256,back_sha256:primary.backSha256};
 const db={async query(q,a=[]){calls.push(q);
  if(q==='BEGIN READ ONLY')return {rows:[]};
  if(q.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(q.includes('collection1_inventory_journal')){const c=cards.find(i=>i.requestId===a[0]);return {rows:badJournal?[]:[{source_reference:c.requestId,transaction_id:c.transactionId,card_serial_id:c.rootSerial,release_code:'GLOBAL-MACRO-I-SLOT-12',character_code:'AJINE-12',rarity_tier:'Common'}]};}
  if(q.includes('Mystery_Card_Preview_Registry'))return {rows:[registry]};
  throw Error(q);
 },async end(){}};
 const build=(db,e,{env}={})=>buildArenaPermanentPackage(db,e,{env,gather,resolve});
 const persist=async(payload,opts)=>{writes.push({payload,apply:opts.apply});return {delivered:!missingProjection}};
 return {db,build,persist,writes,calls};
}
const env={AJINE_ARENA_PERMANENT_DELIVERY_ENABLED:'true',AJINE_ALBUM_ARENA_MINT_ENABLED:'true',AJINE_ALBUM_ARENA_MINT_SHARE:'share_123',AJINE_ARENA_MACRO_PO_SHARE:'share_123'};
test('receipt card bytes and rare replacement bonus become exact owner artifact and metadata, no draw',async()=>{
 for(const paired of [false,true]){
  const f=fixture({paired});
  const p=await f.build(f.db,e);
  assert.equal(p.payload.card_count,paired?3:2);
  assert.equal(p.payload.serial,primary.serial);
  assert.equal(p.mysteryCard.serial,primary.serial);
  assert.equal(p.secondChanceCard?.serial,paired?bonus.serial:undefined);
  assert.equal(p.payload.secondChance?.secondChanceSerial,paired?secondChanceSerial:undefined);
  assert.equal(p.payload.secondChance?.collection_code,paired?'SLAB':undefined);
  const args={env,build:f.build,persist:f.persist,receive:async()=>({verified:true,record:{registration_id:e.registrationId,album_id:albumId,album_copy_number:e.copyNumber}}),assemble:async()=>({registryVerified:true,assignmentRef:primary.serial})};
  const delivered=await deliverArenaPermanentPackage(f.db,e,args);
  assert.equal(delivered.delivered,true);
  const readback=await readArenaPermanentPackage(e,{...args,open:async()=>f.db});
  assert.deepEqual(readback,{mysteryCard:delivered.mysteryCard,secondChanceCard:delivered.secondChanceCard});
  assert.deepEqual(f.writes.map(w=>w.apply),[true,false]);assert.deepEqual(f.writes[0].payload,f.writes[1].payload);
  assert.ok(f.calls.every(q=>q.startsWith('SELECT')||q==='BEGIN READ ONLY'));
 }
});
test('missing PO journal, altered art and missing delivery fail closed; activation is explicit',async()=>{
 for(const [opts,error] of [[{badJournal:true},/ROOT_PRINT_MISMATCH/],[{badArtwork:true},/ARTIFACT_HASH_INVALID/]]){
  const f=fixture(opts);await assert.rejects(f.build(f.db,e),error);assert.equal(f.writes.length,0);
 }
 const f=fixture({missingProjection:true});
 await assert.rejects(deliverArenaPermanentPackage(f.db,e,{env:{},build:f.build,persist:f.persist}),/DELIVERY_DISABLED/);
 await assert.rejects(readArenaPermanentPackage(e,{open:async()=>f.db,build:f.build,persist:f.persist}),/DELIVERY_REQUIRED/);
});
test('existing account projection writes once, requires matching paid Arena slot and rejects overwrite',async()=>{
 const f=fixture(),{payload}=await f.build(f.db,e);
 let saved=null,backReady=true;const commands=[];
 const open=async()=>({async query(q,args=[]){commands.push(q);
  if(q==='BEGIN'||q==='BEGIN READ ONLY'||q==='COMMIT'||q==='ROLLBACK')return {rows:[]};
  if(q.includes('current_database'))return {rows:[{name:'directus_h9v5'}]};
  if(q.includes('ownership_records')){assert.ok(q.includes("a->>'paid'='true'"));assert.deepEqual(args,[e.registrationId,albumId,e.copyNumber,10,po,e.arena.manifestId]);return {rows:[{id:'owner-51'}]};}
  if(q.startsWith('INSERT')){saved??=args[3];return {rows:[]};}
  if(q.startsWith('SELECT 1 FROM public.ajine_mystery_preview_projection'))return {rows:saved===args[3]?[{}]:[]};
  if(q.includes('ajine_album_back_projection'))return {rows:backReady?[{artwork_sha256:sha('album-back'),payload:{registration_id:e.registrationId,album_id:albumId,copy_number:e.copyNumber,back_artwork:'album-back',artwork_sha256:sha('album-back')}}]:[]};
  throw Error(q);
 },async end(){}});
 assert.equal((await persistPermanentArtifactProjection(payload,{connect:open,arena:e.arena})).delivered,true);
 assert.equal((await persistPermanentArtifactProjection(payload,{connect:open,arena:e.arena,apply:false})).delivered,true);
 await assert.rejects(persistPermanentArtifactProjection({...payload,serial:'other'},{connect:open,arena:e.arena}),/PROJECTION_CONFLICT/);
 assert.equal(JSON.parse(saved).serial,payload.serial);
 backReady=false;
 await assert.rejects(persistPermanentArtifactProjection(payload,{connect:open,arena:e.arena,apply:false}),/ALBUM_BACK_DELIVERY_REQUIRED/);
});
