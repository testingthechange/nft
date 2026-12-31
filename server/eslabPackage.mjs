import {createHash,createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {resolveBetaMetadataUrl} from './nftBetaMetadataUri.mjs';
import {permanentArtifactImage} from './permanentArtifactProjection.mjs';
import {buildAlbumBackReturn} from './albumBackReturn.mjs';

const digest=data=>createHash('sha256').update(data).digest('hex');
function requireMatch(ok){
  if(!ok) throw Error('ESLAB_PACKAGE_HELD');
}
const present=x=>typeof x==='string'&&x.trim().length>0;

async function download(url,max,accept){
  const response=await fetch(url,{redirect:'error',headers:{Accept:accept},signal:AbortSignal.timeout(9000)});
  requireMatch(response.ok && Number(response.headers.get('content-length')||0)<=max);
  const chunks=[];
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;
    requireMatch(size<=max);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export async function readArtwork(b,r,env=process.env){
  const {default:pg}=await import('pg');
  requireMatch(env.AJINE_COMMERCIAL_READONLY_DATABASE_URL);
  const c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:4000,statement_timeout:5000});
  await c.connect();
  try{
    const {rows}=await c.query(`SELECT p.payload,p.artwork_sha256,a.artwork_sha256 AS back_hash
      FROM public.ownership_records o
      JOIN public.ajine_mystery_preview_projection p ON p.ownership_record_id=o.id::text
      JOIN public.ajine_album_back_projection a ON a.ownership_record_id=o.id::text AND a.registration_id=p.registration_id
      WHERE current_database()='directus_h9v5' AND o.id::text=$1 AND o.clerk_user_id=$2
      AND p.registration_id=$3 AND o.copy_id='BETA-'||p.registration_id
      AND 'COPY-'||o.copy_number::text=$4 AND 'ALBUM-BETA-'||o.share_id=$5
      AND o.ownership_status IN ('registered','beta_registered') AND o.burned=false
      AND o."NFT_Status______"='minted' AND o.provenance_status='verified'
      AND o."Chain___"=$6 AND lower(o.nft_contract_address)=$7 AND o."NFT_Token_ID__"::text=$8`,
      [b.record_id,b.user_id,b.registration_id,b.copy_number,r.album_id,b.network,b.contract_address.toLowerCase(),b.token_id]);
    requireMatch(rows.length===1);
    return rows[0];
  }finally{await c.end();}
}

function card(raw,m){
  requireMatch(raw?.assigned===true && raw.finalized===true && m?.assigned===true && m.finalized===true &&
    present(m.serial) && m.serial===raw.serial && m.pairSha256===raw.artwork_sha256 &&
    /^[a-f0-9]{64}$/.test(m.pairSha256) && [m.releaseCode,m.characterCode,m.rarity].every(present));
  const image=side=>{
    const v=raw[side];
    requireMatch(typeof v?.base64==='string'&&v.base64.length<=3000000&&v.sha256===m[side+'Sha256']);
    const result=permanentArtifactImage(Buffer.from(v.base64,'base64'),v.sha256);
    requireMatch(result.mime===v.mime);
    return result;
  };
  return {serial:m.serial,releaseCode:m.releaseCode,characterCode:m.characterCode,rarity:m.rarity,
    pairSha256:m.pairSha256,front:image('front'),back:image('back')};
}

export function assemble({b,r,back,assignment,projection,metadata,cover,key}){
  const a=buildAlbumBackReturn(back);
  const p=projection.payload,m=metadata.mysteryCard;
  requireMatch(p.schemaVersion==='ajine.permanent-mystery-artifact.v1' &&
    projection.artwork_sha256===p.artwork_sha256 && projection.back_hash===a.artwork_sha256);
  for(const item of [p,a,assignment]){
    requireMatch(item.registration_id===r.registration_id&&item.album_id===r.album_id&&item.copy_number===r.album_copy_number);
  }
  requireMatch(metadata.registrationId===r.registration_id&&metadata.albumId===r.album_id&&metadata.copyNumber===r.album_copy_number &&
    [metadata.albumTitle,metadata.artist].every(present) && assignment.assembly_status==='verified' &&
    assignment.assignment_ref===m.serial && assignment.character_code===m.characterCode &&
    assignment.release_code===m.releaseCode && assignment.rarity_tier===m.rarity &&
    assignment.artwork_pair_sha256===m.pairSha256 && assignment.front_sha256===m.frontSha256 && assignment.back_sha256===m.backSha256);
  const mystery=card(p,m);
  let bonus;
  if(p.secondChance||metadata.secondChanceCard||p.card_count===3){
    const extra=metadata.secondChanceCard;
    requireMatch(p.card_count===3&&present(extra?.secondChanceSerial)&&extra.secondChanceSerial===p.secondChance?.secondChanceSerial&&extra.serial!==m.serial);
    bonus={...card(p.secondChance,extra),secondChanceSerial:extra.secondChanceSerial};
  }
  requireMatch(r.mint_confirmation_date&&r.registration_date&&key.asymmetricKeyType==='ed25519');
  // Sign the exact UTF-8 file. JSONB key reordering cannot change the signed bytes.
  const file=JSON.stringify({
    format:'blockradius.eslab.v1',requestId:b.request_id,registrationId:r.registration_id,
    albumId:r.album_id,copyNumber:r.album_copy_number,albumTitle:metadata.albumTitle,artist:metadata.artist,
    registeredAt:r.registration_date,edition:a.edition,rarity:a.rarity,
    nft:{network:r.polygon_network,contract:r.contract_address,tokenId:r.token_id,
      transaction:r.transaction_hash,confirmedAt:r.mint_confirmation_date,metadataUri:r.metadata_url},
    albumFront:permanentArtifactImage(cover,digest(cover)),
    albumBack:{mime:'image/svg+xml',base64:Buffer.from(a.back_artwork).toString('base64'),sha256:a.artwork_sha256},
    mystery,...(bonus?{bonus}:{})
  });
  const signature=sign(null,Buffer.from(file),key).toString('base64');
  return {file,sha256:digest(file),signature};
}

export async function stagePackage(db,b,r,{env=process.env,read=readArtwork,get=download}={}){
  requireMatch(present(env.ESLAB_SIGNING_KEY_PEM));
  const key=createPrivateKey(env.ESLAB_SIGNING_KEY_PEM);
  const {url}=resolveBetaMetadataUrl(r.metadata_url,{env});
  const metadata=JSON.parse((await get(url,65536,'application/json')).toString());
  const src=new URL(metadata.image);
  const hosts=(env.ESLAB_COVER_HOSTS||'smartb5ajine.onrender.com,thirdparty-tz9x.onrender.com,directus-otul.onrender.com').split(',').map(s=>s.trim());
  requireMatch(src.protocol==='https:'&&!src.username&&!src.password&&!src.port&&hosts.includes(src.hostname));
  const cover=await get(src.href,2250000,'image/png,image/jpeg,image/webp');
  const [back,assignment]=await Promise.all(['Album_Back_Registry','Mystery_Card_Preview_Registry'].map(async table=>{
    const {rows}=await db.query('SELECT * FROM public."'+table+'" WHERE registration_id=$1 FOR SHARE',[b.registration_id]);
    requireMatch(rows.length===1);
    return rows[0];
  }));
  const projection=await read(b,r,env);
  const bundle=assemble({b,r,back,assignment,projection,metadata,cover,key});
  const {rows}=await db.query(`INSERT INTO ajine_private.export_holding_room(request_id,manifest)
    VALUES($1,$2::jsonb) ON CONFLICT(request_id) DO UPDATE
    SET manifest=ajine_private.export_holding_room.manifest || EXCLUDED.manifest
    WHERE ajine_private.export_holding_room.status='pending'
    AND (NOT (ajine_private.export_holding_room.manifest ? 'eslab')
      OR ajine_private.export_holding_room.manifest->'eslab'->>'sha256'=$3)
    RETURNING manifest->'eslab' AS stored`,[b.request_id,JSON.stringify({
      schemaVersion:1,copyNumber:b.copy_number,complete:false,releaseEnabled:false,eslab:bundle
    }),bundle.sha256]);
  const stored=rows[0]?.stored;
  requireMatch(stored?.file===bundle.file && stored.sha256===bundle.sha256 &&
    verify(null,Buffer.from(stored.file),createPublicKey(key),Buffer.from(stored.signature,'base64')));
  return {requestId:b.request_id,status:'ready',sha256:bundle.sha256,deliveryEnabled:false,execution_enabled:false};
}
