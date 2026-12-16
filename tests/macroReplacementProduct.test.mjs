import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {resolveMacroProductForRoot,readAssignedMacroArtwork,dilutionPairDigest} from '../server/macro/macroReplacementProduct.mjs';
import {verifyLiveBlueprint} from '../server/executeLiveSerialDilution.mjs';
import {assembleStoredMysteryArtwork} from '../server/productAssemblyArtwork.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const root={collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:'GLOBAL-MACRO-I-SLOT-12',characterCode:'AJINE-11',rarityTier:'Common',cardSerialId:'STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-000000001'};
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const mapping={request_id:3,transaction_ref:uuid(1),source_collection:root.collectionCode,source_release:root.releaseCode,source_character:root.characterCode,source_rarity:'Common',source_serial:root.cardSerialId,
 destination_collection:'SLAB',destination_release:'SLAB-01-R1',destination_character:'SLAB-01',destination_rarity:'Legendary',destination_serial:'SLAB-SLAB-01-R1-000000001',macro_intake_rarity:'Common',
 allocation_status:'confirmed',request_collection:'SLAB',request_source:'STREET-PHARAOHS',macro_transfer_ref:uuid(1),confirmed_inventory_qty:'500',requested_inventory_qty:'500'};
const front=Buffer.from('front'),back=Buffer.from('back');
const a={collection_code:'SLAB',release_code:'SLAB-01-R1',character_code:'SLAB-01',rarity_tier:'Legendary',front_artwork:uuid(2),back_artwork:uuid(3),front_bytes:front,back_bytes:back,front_sha256:hash(front),back_sha256:hash(back)};
a.pair_sha256=dilutionPairDigest({collectionCode:a.collection_code,releaseCode:a.release_code,characterCode:a.character_code,rarityTier:a.rarity_tier,frontArtwork:'directus-file:'+a.front_artwork,backArtwork:'directus-file:'+a.back_artwork,frontSha256:a.front_sha256,backSha256:a.back_sha256});
function db(m=mapping,art=a,{printed=true}={}){
 return {async query(sql,args){
  if(sql.includes('Dilution_Serial_Log'))return {rows:m&&(!sql.includes('destination_serial=$1')||printed)?[m]:[]};
  if(sql.includes('dilution_artwork_snapshots'))return {rows:art?[art]:[]};
  if(sql.includes('collection1_artwork_serial_ranges'))return {rows:[{pair_sha256:'root-pair',front_bytes:front,back_bytes:back,pair_data:{collectionCode:root.collectionCode,characterCode:root.characterCode,frontArtwork:'front',backArtwork:'back',frontSha256:hash(front),backSha256:hash(back)}}]};
  throw Error('UNEXPECTED_SQL');
 }};
}
test('one selected Common root resolves a Legendary replacement with immutable bytes',async()=>{
 const r=await resolveMacroProductForRoot(db(),root);
 assert.equal(r.root.cardSerialId,root.cardSerialId);assert.equal(r.product.cardSerialId,mapping.destination_serial);
 assert.equal(r.product.macroIntakeRarity,'Common');assert.equal(r.product.rarityTier,'Legendary');assert.equal(r.artwork.pairSha256,a.pair_sha256);
 assert.equal(r.replaced,true);
 const base=await resolveMacroProductForRoot(db(null),root);
 assert.equal(base.product.cardSerialId,root.cardSerialId);assert.equal(base.replaced,false);
});
test('rejects unconfirmed mapping, source drift, missing snapshot, tampered artwork and unprinted destination',async()=>{
 await assert.rejects(resolveMacroProductForRoot(db({...mapping,allocation_status:'serial_submitted'}),root),/NOT_CONFIRMED/);
 await assert.rejects(resolveMacroProductForRoot(db({...mapping,source_character:'OTHER'}),root),/ROOT_MISMATCH/);
 await assert.rejects(resolveMacroProductForRoot(db(mapping,null),root),/ARTWORK_NOT_VERIFIED/);
 await assert.rejects(resolveMacroProductForRoot(db(mapping,{...a,front_bytes:Buffer.from('changed')}),root),/ARTWORK_NOT_VERIFIED/);
 await assert.rejects(readAssignedMacroArtwork(db(mapping,a,{printed:false}),{serial:mapping.destination_serial,releaseCode:mapping.destination_release}),/NOT_ASSIGNED/);
});
test('production assembly reads the actual confirmed and printed replacement rather than root artwork',async()=>{
 const values={assignmentRef:mapping.destination_serial,releaseId:mapping.destination_release,characterCode:mapping.destination_character,rarityTier:'Legendary',frontArtwork:'directus-file:'+a.front_artwork,backArtwork:'directus-file:'+a.back_artwork};
 const board={mode:'verified_projection',identity:{registrationId:'123',albumId:'ALBUM',copyNumber:'COPY'},groups:{macroMystery:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{status:'ready',value}]))}};
 const assembled=await assembleStoredMysteryArtwork(db(),{board});assert.equal(assembled.mystery.assignmentRef,mapping.destination_serial);assert.equal(assembled.mystery.pairSha256,a.pair_sha256);assert.equal(assembled.deliveryAuthorized,false);
});
test('sealed dilution blueprint must match live release and both artwork files exactly',()=>{
 const b={collection_code:'SLAB',requested_quantity:5,blueprint:[{releaseId:uuid(4),characterId:'12',releaseCode:'SLAB-01-R1',characterCode:'SLAB-01',rarityTier:'Legendary',quantity:5,frontArtwork:a.front_artwork,customBackArtwork:a.back_artwork}]};
 const row={collection_code:'SLAB',release_id:uuid(4),character_id:'12',release_code:'SLAB-01-R1',character_code:'SLAB-01',rarity_tier:'Legendary',lifetime_max_supply:5,status:'draft',distribution_enabled:false,front_artwork:a.front_artwork,back_artwork:a.back_artwork,
  release_artwork:null,collection_serial_prefix:null,collection_serial_first:null,collection_serial_last:null,collection_serial_count:null};
 assert.equal(verifyLiveBlueprint(b,[row]),true);
 assert.throws(()=>verifyLiveBlueprint(b,[{...row,back_artwork:uuid(5)}]),/DRIFT/);
 assert.throws(()=>verifyLiveBlueprint(b,[{...row,lifetime_max_supply:6}]),/DRIFT/);
});
