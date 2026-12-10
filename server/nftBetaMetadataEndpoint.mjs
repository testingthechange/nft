import {mysteryPreviewRequired,prepareMysteryPreviewMetadata} from './mysteryPreviewMetadata.mjs';
// Read-only NFT metadata based on the CURRENT published Directus manifest.
// No operator-provided artwork copy and no metadata mutation.
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import pg from 'pg';
async function verifyStandardRelease(shareId,env){
 if(!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('STANDARD_RELEASE_READBACK_UNAVAILABLE');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{await db.query('BEGIN READ ONLY');if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const {rows}=await db.query('SELECT release_type FROM public.player_manifests WHERE share_id=$1 ORDER BY id DESC LIMIT 1',[shareId]);
 if(rows[0]?.release_type!=='standard')throw Error('STANDARD_RELEASE_NOT_CONFIRMED');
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
export async function readVerifiedBlockRadiusManifest({fetcher=fetch,env=process.env,shareId=SHARE_ID}={}){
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
 if(!allowedShares.has(shareId))await verifyStandardRelease(shareId,env);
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
    manifestId:String(record.id??''),publishedAt:String(record.publishedAt??'')});
}
export async function buildFirstBetaMetadata({env=process.env,fetcher=fetch,registrationId='6',readRegistration=readCommercialPreprintRegistration}={}){
 const e=await readRegistration(registrationId,{env});
 if(e?.registrationId!==registrationId||e.verified!==true||e.registrationVerified!==true||
    e.paymentRecordMatched!==true||e.ownershipVerified!==true||
    !/^ALBUM-BETA-share_[0-9]+$/.test(e.albumId??'')||!/^COPY-BETA-[1-9][0-9]*$/.test(e.copyNumber??''))
   throw Error('BETA_REGISTRATION_NOT_VERIFIED');
 const manifest=await readVerifiedBlockRadiusManifest({fetcher,env,shareId:e.albumId.slice('ALBUM-BETA-'.length)});
 const mysteryCard=mysteryPreviewRequired(registrationId,env)?await prepareMysteryPreviewMetadata(e,{env}):null;
 return Object.freeze({
   ...(mysteryCard?{mysteryCard}:{}),
   name:manifest.albumTitle+' — Beta Album Copy',
   description:'AJINE Polygon Amoy testnet album copy. Development prototype; not a production NFT.',
   image:manifest.coverUrl,
   albumTitle:manifest.albumTitle,artist:manifest.artist,
   registrationId:e.registrationId,albumId:e.albumId,copyNumber:e.copyNumber
 });
}
