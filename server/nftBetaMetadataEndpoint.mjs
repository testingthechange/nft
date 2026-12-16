import {readStandardRegistrationEligibility} from './standardReleaseAdmission.mjs';
import {readArenaPermanentPackage} from './arenaPermanentPackage.mjs';
import {readStandardPermanentMystery} from './standardPermanentMysteryMetadata.mjs';
import {mysteryPreviewRequired,prepareMysteryPreviewMetadata} from './mysteryPreviewMetadata.mjs';
// Read-only NFT metadata based on the CURRENT published Directus manifest.
// No operator-provided artwork copy and no metadata mutation.
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import pg from 'pg';
import {readPostedMicroEdition,publicMicroEdition} from './microEditionV2.mjs';
export async function verifyStandardRelease(shareId,env,{registrationId,manifestId}={}){
 if(!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('STANDARD_RELEASE_READBACK_UNAVAILABLE');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{await db.query('BEGIN READ ONLY');if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 if(registrationId!==undefined)return await readStandardRegistrationEligibility(db,{shareId,registrationId,manifestId});
 const {rows}=await db.query('SELECT release_type FROM public.player_manifests WHERE share_id=$1 ORDER BY id DESC LIMIT 1',[shareId]);
 return rows[0]?.release_type==='standard';
 }finally{await db.end();}
}
// New Arena shares are admitted only by the current authoritative commercial manifest,
// never by adding another sandbox share to the legacy allowlist.
export async function verifyArenaReleaseManifest(shareId,manifestId,env){
 if(!/^share_[0-9]+$/.test(shareId??'')||typeof manifestId!=='string'||!manifestId||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('ARENA_RELEASE_READBACK_UNAVAILABLE');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{await db.query('BEGIN READ ONLY');if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const {rows}=await db.query('SELECT release_type,"publishId" AS manifest_id FROM public.player_manifests WHERE share_id=$1 ORDER BY id DESC LIMIT 1',[shareId]);
 return rows.length===1&&rows[0].release_type==='arena'&&rows[0].manifest_id===manifestId;
 }finally{await db.end();}
}
const PUBLISHED='https://smartb5ajine.onrender.com/api/manifests/';
const SHARE_ID='share_475784';
const allowedShares=new Set([SHARE_ID,'share_736487','share_778187']);
function object(v){
 if(v&&typeof v==='object'&&!Array.isArray(v))return v;
 if(typeof v==='string'){try{const x=JSON.parse(v);if(x&&typeof x==='object'&&!Array.isArray(x))return x;}catch{}}
 return {};
}
function tracks(v){if(Array.isArray(v))return v;if(typeof v==='string'){try{const a=JSON.parse(v);if(Array.isArray(a))return a;}catch{}}return [];}
function validCover(raw){
 if(typeof raw!=='string'||raw.length>2048)throw Error('BETA_MANIFEST_COVER_MISSING');
 let u;try{u=new URL(raw);}catch{throw Error('BETA_MANIFEST_COVER_URL_INVALID');}
 if(u.protocol!=='https:'||u.username||u.password||u.hash||u.port||!u.hostname||
    u.hostname==='localhost'||u.hostname.endsWith('.local')||
    /^\\d+\\.\\d+\\.\\d+\\.\\d+$/.test(u.hostname))
   throw Error('BETA_MANIFEST_COVER_URL_INVALID');
 return u.href;
}
export async function readVerifiedBlockRadiusManifest({fetcher=fetch,env=process.env,shareId=SHARE_ID,arenaManifestId,standardRegistrationId,verifyArena=verifyArenaReleaseManifest}={}){
 if(!/^share_[0-9]+$/.test(shareId))throw Error('BETA_REGISTRATION_NOT_VERIFIED');
 const response=await fetcher(PUBLISHED+encodeURIComponent(shareId),{
  method:'GET',redirect:'error',headers:{Accept:'application/json'},
  signal:AbortSignal.timeout(15000)
 });
 if(!response.ok)throw Error('BETA_PUBLISHED_MANIFEST_HTTP_'+response.status);
 const payload=await response.json();
 const record=object(payload?.data?.shareId?payload.data:payload);
 if(record.shareId!==shareId||!tracks(record.tracks).length||!record.publishId||!record.publishedAt)
   throw Error('BETA_PUBLISHED_MANIFEST_NOT_FOUND');
 if(arenaManifestId!==undefined){
  if(record.publishId!==arenaManifestId||!await verifyArena(shareId,arenaManifestId,env))throw Error('ARENA_RELEASE_MANIFEST_NOT_CONFIRMED');
 }else if(!allowedShares.has(shareId)&&!await verifyStandardRelease(shareId,env,{registrationId:standardRegistrationId,manifestId:record.publishId}))throw Error('STANDARD_RELEASE_NOT_CONFIRMED');
 const album=object(record.album);
 const nested=object(object(record.manifest_json||record.manifestJson||record.manifest).album);
 const meta=object(album.meta);
 const name=[meta.albumTitle,album.title,object(nested.meta).albumTitle,nested.title,record.albumTitle,record.title]
   .find(x=>typeof x==='string'&&x.trim());
 if(typeof name!=='string'||!name.trim())
    throw Error('BETA_MANIFEST_ALBUM_TITLE_MISMATCH');
 const artist=[meta.artistName,album.artist,object(nested.meta).artistName,nested.artist,record.artistName,record.artist].find(x=>typeof x==='string'&&x.trim());
 if(!artist)throw Error('BETA_MANIFEST_ARTIST_MISSING');
 const cover=[album.coverUrl,nested.coverUrl,record.coverUrl,record.cover_url,object(album.cover).previewUrl,object(nested.cover).previewUrl]
   .find(x=>typeof x==='string'&&x.trim());
 return Object.freeze({albumTitle:name.trim(),artist:artist.trim(),coverUrl:validCover(cover),shareId,
    manifestId:arenaManifestId??String(record.id??''),publishedAt:String(record.publishedAt??'')});
}
export async function buildFirstBetaMetadata({env=process.env,fetcher=fetch,registrationId='6',readRegistration=readCommercialPreprintRegistration}={}){
 const e=await readRegistration(registrationId,{env});
 if(e?.registrationId!==registrationId||e.verified!==true||e.registrationVerified!==true||
    e.paymentRecordMatched!==true||e.ownershipVerified!==true||
    !/^ALBUM-BETA-share_[0-9]+$/.test(e.albumId??'')||!/^COPY-BETA-[1-9][0-9]*$/.test(e.copyNumber??''))
   throw Error('BETA_REGISTRATION_NOT_VERIFIED');
 const edition=await readPostedMicroEdition(e,{env});
 const arenaPackage=e.arena&&edition?await readArenaPermanentPackage(e,{env}):null;
 const manifest=await readVerifiedBlockRadiusManifest({fetcher,env,shareId:e.albumId.slice('ALBUM-BETA-'.length),...(e.arena?{arenaManifestId:e.arena.manifestId}:{standardRegistrationId:e.registrationId})});
 const testPackage=registrationId==='35'&&e.albumId==='ALBUM-BETA-share_568240'&&e.copyNumber==='COPY-BETA-2'?Object.freeze({
   schemaVersion:'ajine.standard-test-package.v1',testOnly:true,
   serial:'TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-005220070',
   artwork:Object.freeze({
    albumFront:'e119dfffe87e1c9651dcc789522c11c8d1bbe1b747888df46c066494959ee1cf',
    albumBack:'b3cbfb532982b83c09826cfda7bfa01524f80ee9b06c97664835734f8bb8b54a',
    mysteryFront:'0ad6c464a7e496b9cdf7da35da265ff5351610ebde705353f9fd304a7f8063c1',
    mysteryBack:'b2e548b7787e51a781ff0fe625c70daee5b47bd7116a020f65e15a0d28d7a76b'
   })
 }):null;
 const permanentMode=!arenaPackage&&!testPackage&&env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'&&await verifyStandardRelease(manifest.shareId,env,{registrationId:e.registrationId});
 const permanentMystery=permanentMode?await readStandardPermanentMystery(e,{env}):null;
 if(edition&&!permanentMode&&!arenaPackage)throw Error('MICRO_PERMANENT_MYSTERY_REQUIRED');
 if(permanentMode&&!permanentMystery)throw Error('PERMANENT_MYSTERY_NOT_VERIFIED');
 const mysteryCard=arenaPackage?.mysteryCard??permanentMystery??(!testPackage&&mysteryPreviewRequired(registrationId,env)?await prepareMysteryPreviewMetadata(e,{env}):null);
 return Object.freeze({
   ...(edition?{albumEdition:publicMicroEdition(edition)}:{}),
   ...(testPackage?{testPackage}:{}),
   ...(mysteryCard?{mysteryCard}:{}),
   ...(arenaPackage?.secondChanceCard?{secondChanceCard:arenaPackage.secondChanceCard}:{}),
   name:manifest.albumTitle+' — Beta Album Copy',
   description:'AJINE Polygon Amoy testnet album copy. Development prototype; not a production NFT.',
   image:manifest.coverUrl,
   albumTitle:manifest.albumTitle,artist:manifest.artist,
   registrationId:e.registrationId,albumId:e.albumId,copyNumber:e.copyNumber
 });
}

