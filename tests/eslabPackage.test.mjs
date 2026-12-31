import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,generateKeyPairSync,verify} from 'node:crypto';
import {stagePackage} from '../server/eslabPackage.mjs';
import {permanentArtifactImage} from '../server/permanentArtifactProjection.mjs';

const hash=v=>createHash('sha256').update(v).digest('hex');
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const cover=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/l9sAAAAASUVORK5CYII=','base64');
const image=permanentArtifactImage(cover,hash(cover));
function fixture(){
  const id={registration_id:'48',album_id:'ALBUM-BETA-share_475784',copy_number:'COPY-BETA-14'};
  const b={...id,request_id:'12345678-1234-1234-1234-123456789abc'};
  const r={...id,album_copy_number:id.copy_number,registration_date:'2026-12-01',mint_confirmation_date:'2026-12-02',
    metadata_url:'ipfs://bafy'+'a'.repeat(45),token_id:'23',polygon_network:'polygon-amoy',
    contract_address:'0x'+'a'.repeat(40),transaction_hash:'0x'+'b'.repeat(64),purchase_transaction_id:'secret'};
  const back={...id,edition:'1',rarity:'Common',status:'registered',rules_version:'v1',design_template:'album',
    background_color_hex:'#222222',back_artwork:'<svg/>',artwork_sha256:hash('<svg/>')};
  const projection={artwork_sha256:hash('pair'),back_hash:back.artwork_sha256,payload:{...id,
    schemaVersion:'ajine.permanent-mystery-artifact.v1',assigned:true,finalized:true,serial:'CARD-000000001',
    artwork_sha256:hash('pair'),front:{...image},back:{...image}}};
  const assignment={...id,assignment_ref:projection.payload.serial,character_code:'A',rarity_tier:'Common',
    release_code:'R',artwork_pair_sha256:hash('pair'),front_sha256:image.sha256,back_sha256:image.sha256,assembly_status:'verified'};
  const metadata={albumId:id.album_id,registrationId:id.registration_id,copyNumber:id.copy_number,
    albumTitle:'Album',artist:'Artist',image:'https://smartb5ajine.onrender.com/cover',
    mysteryCard:{assigned:true,finalized:true,serial:assignment.assignment_ref,pairSha256:hash('pair'),
      frontSha256:image.sha256,backSha256:image.sha256,characterCode:'A',releaseCode:'R',rarity:'Common'}};
  const env={ESLAB_SIGNING_KEY_PEM:privateKey.export({type:'pkcs8',format:'pem'}).toString()};
  let stored;
  const db={query:async(sql,args)=>{
    if(sql.startsWith('SELECT'))return {rows:[sql.includes('Album_Back')?back:assignment]};
    if(stored&&stored.sha256!==args[2])return {rows:[]};
    stored=JSON.parse(args[1]).eslab;
    return {rows:[{stored}]};
  }};
  const run=()=>stagePackage(db,b,r,{env,read:async()=>projection,get:async url=>
    url.includes('/ipfs/')?Buffer.from(JSON.stringify(metadata)):cover});
  return {run,env,metadata,assignment,projection,back,stored:()=>stored};
}
test('signed four-image file, repeatable receipt, no private details',async()=>{
  const f=fixture(),receipt=await f.run(),s=f.stored();
  assert.equal(receipt.deliveryEnabled,false);
  assert.equal(receipt.sha256,hash(s.file));
  assert.ok(verify(null,Buffer.from(s.file),publicKey,Buffer.from(s.signature,'base64')));
  assert.ok(!s.file.includes('secret'));
  const p=JSON.parse(s.file);
  assert.ok([p.albumFront,p.albumBack,p.mystery.front,p.mystery.back].every(i=>i.base64));
  assert.deepEqual(await f.run(),receipt);
  f.metadata.artist='Changed';
  await assert.rejects(f.run);
});
test('fail closed before storing incomplete or mismatched files',async()=>{
  for(const alter of [f=>delete f.env.ESLAB_SIGNING_KEY_PEM,f=>f.back.back_artwork='bad',
    f=>f.metadata.image='https://untrusted.invalid/file',f=>f.assignment.assignment_ref='wrong',
    f=>f.metadata.registrationId='1',f=>f.projection.payload.front.base64='AA==',
    f=>f.projection.payload.card_count=3,f=>f.projection.payload.finalized=false]){
    const f=fixture();alter(f);await assert.rejects(f.run);assert.equal(f.stored(),undefined);
  }
});
