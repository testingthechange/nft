import pg from 'pg';
import {deliverStandardTestArtifact} from './standardTestArtifactDelivery.mjs';
import {queueAlbumBackRegistration} from './albumBackAutomation.mjs';
import {createHash} from 'node:crypto';
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import {readVerifiedBlockRadiusManifest} from './nftBetaMetadataEndpoint.mjs';
import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
import {readAlbumBackManifest} from './albumBackManifestProjection.mjs';
import {createBlock1Collection1Source} from './macro/block1Collection1Source.mjs';
import {createCollection1MacroGenerator} from './macro/block1Collection1Generator.mjs';
import {prepareTestCollection1Cards} from './macro/testCollection1Artwork.mjs';
import {readCollection1ArtworkPair} from './macro/collection1DirectusArtwork.mjs';
import {randomInt} from 'node:crypto';
import {createStandardGatheringMacroBridge} from './standardGatheringMacroBridge.mjs';
import {verifyTestFourArtworkPackage} from './testFourArtworkPackage.mjs';
export async function gatherTestStandardPackage(id,{env=process.env}={}){
if(!/^[1-9][0-9]*$/.test(id??''))throw Error('EXACT_REGISTRATION_REQUIRED');
const e=await readCommercialPreprintRegistration(id,{env});
if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||e.registrationId!==id)throw Error('REGISTRATION_NOT_VERIFIED');
const identity={registrationId:id,albumId:e.albumId,copyNumber:e.copyNumber};
const verifiedRegistration={verified:true,record:{registration_id:id,album_id:e.albumId,album_copy_number:e.copyNumber}};
const manifest=await readAlbumBackManifest(buildNftGatheringBoard({verifiedRegistration}),{env});
const cover=await readVerifiedBlockRadiusManifest({env,shareId:e.albumId.slice('ALBUM-BETA-'.length)});
const token=env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token)throw Error('ARTWORK_TOKEN_REQUIRED');
const q=new URLSearchParams({'filter[registration_id][_eq]':id,limit:'2'});
const readBack=async()=>{
const response=await fetch('https://directus-on-nft.onrender.com/items/Album_Back_Registry?'+q,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
if(!response.ok)throw Error('ALBUM_BACK_READ_FAILED');
return (await response.json()).data;
};
let rows=await readBack();
if(!Array.isArray(rows))throw Error('ALBUM_BACK_READ_INVALID');
if(rows.length===0){
 if(env.AJINE_STANDARD_GATHERING_PING!=='true'||env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID!==id||['AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_ALBUM_STANDARD_MINT_ENABLED','AJINE_ALBUM_ARENA_MINT_ENABLED'].some(k=>env[k]!=='false'))throw Error('ALBUM_BACK_NOT_REGISTERED');
 await queueAlbumBackRegistration(id,{env});
 rows=await readBack();
}
const back=rows?.[0];
if(rows?.length!==1||back.registration_id!==id||back.album_id!==e.albumId||back.copy_number!==e.copyNumber||back.manifest_id!==manifest.manifestId||back.status!=='registered'||typeof back.back_artwork!=='string')throw Error('ALBUM_BACK_NOT_REGISTERED');
const image=await fetch(cover.coverUrl,{redirect:'error',signal:AbortSignal.timeout(15000)});
if(!image.ok||!image.headers.get('content-type')?.startsWith('image/'))throw Error('ALBUM_FRONT_READ_FAILED');
const bytes=Buffer.from(await image.arrayBuffer());
if(!bytes.length||bytes.length>20000000)throw Error('ALBUM_FRONT_SIZE_INVALID');
const hash=v=>createHash('sha256').update(v).digest('hex');
const snapshot=await createBlock1Collection1Source()();
const real=env.AJINE_STANDARD_REAL_COMMON_TEST==='true';
if(real&&(env.AJINE_STANDARD_GATHERING_PING!=='true'||env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID!==id||Number(id)<=34||['AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_ALBUM_STANDARD_MINT_ENABLED','AJINE_ALBUM_ARENA_MINT_ENABLED'].some(k=>env[k]!=='false')))throw Error('REAL_COMMON_TEST_GUARD');
const common=snapshot.releases.filter(r=>r.rarityTier==='Common'&&['AJINE-11','AJINE-12'].includes(r.characterCode));
if(real&&common.length!==2)throw Error('COMMON_TEST_RELEASES_REQUIRED');
let saved=null;
if(real){
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL});
 try{await db.connect();if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');const rows=(await db.query('SELECT * FROM ajine_private.test_mystery_artwork_snapshots WHERE registration_id=$1',[id])).rows;if(rows.length>1)throw Error('TEST_SNAPSHOT_AMBIGUOUS');saved=rows[0]??null;}finally{await db.end();}
}
const cards=saved?[{...common.find(r=>r.characterCode===saved.character_code),pair:saved.pair_data,frontBytes:saved.front_bytes,backBytes:saved.back_bytes}]:real?await Promise.all(common.map(async r=>({...r,...await readCollection1ArtworkPair({characterCode:r.characterCode,token:env.AJINE_DIRECTUS_TOKEN,includeBytes:true})}))):await prepareTestCollection1Cards({snapshot,token:env.AJINE_DIRECTUS_TOKEN});
const select=createCollection1MacroGenerator({readCollection1Ranges:async()=>snapshot});
let selected,card;
const bridge=createStandardGatheringMacroBridge({requestMacro:async po=>{
 if(po.quantity!==1||selected)throw Error('TEST_PO_INVALID');
 if(saved){const r=common.find(r=>r.characterCode===saved.character_code);if(!r||!saved.assignment_ref.startsWith('TEST-ONLY-'+r.serialPrefix+'-')||saved.pair_data?.pairSha256!==saved.pair_sha256)throw Error('TEST_SNAPSHOT_IDENTITY_INVALID');selected={...r,cardSerialId:saved.assignment_ref.slice('TEST-ONLY-'.length)};}else if(real){const r=common[randomInt(common.length)];selected={...r,cardSerialId:r.serialPrefix+'-'+String(r.firstSequence+randomInt(r.totalCount)).padStart(9,'0')};}else selected=await select();
 card=cards.find(c=>c.releaseCode===selected.releaseCode&&c.characterCode===selected.characterCode&&c.rarityTier===selected.rarityTier);
 if(!card)throw Error('TEST_CARD_NOT_FOUND');
 return {confirmed:true,...identity,assignmentRef:'TEST-ONLY-'+selected.cardSerialId,releaseId:selected.releaseCode,characterCode:selected.characterCode,rarityTier:selected.rarityTier,frontArtwork:card.pair.frontArtwork,backArtwork:card.pair.backArtwork};
}});
const result=await bridge({verifiedRegistration});
if(!result.readyForDownstreamValidation)throw Error('GATHERING_NOT_READY');
const fields=result.board.groups.macroMystery;
const packageResult=verifyTestFourArtworkPackage({identity,album:{...identity,front:{bytes,sha256:hash(bytes)},back:{bytes:Buffer.from(back.back_artwork),sha256:back.artwork_sha256}},mystery:{...result.board.identity,testOnly:true,serial:fields.assignmentRef.value,front:{bytes:real?card.frontBytes:Buffer.from(fields.frontArtwork.value),sha256:card.pair.frontSha256},back:{bytes:real?card.backBytes:Buffer.from(fields.backArtwork.value),sha256:card.pair.backSha256}}});
if(real){await deliverStandardTestArtifact({identity,serial:fields.assignmentRef.value,card,env});}
return {...packageResult,requested:1,returned:1,temporaryMysteryFront:!real,delivered:real};
}
