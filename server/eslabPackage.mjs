import {accountCover} from './eslabAccountCover.mjs';
import {createPrivateKey,createPublicKey,sign,verify} from 'node:crypto';
import {resolveBetaMetadataUrl} from './nftBetaMetadataUri.mjs';
import {digest,verifyImage,albumBackImage} from './eslabImages.mjs';
import {buildAlbumBackReturn} from './albumBackReturn.mjs';

function check(ok){
  if(!ok)throw Error('ESLAB_PACKAGE_HELD');
}
const present=x=>typeof x==='string'&&x.trim().length>0;
const one=({rows})=>{check(rows.length===1);return rows[0];};

export async function readAccount(b,r,includeArt,env=process.env){
  const {default:pg}=await import('pg');
  check(env.AJINE_COMMERCIAL_READONLY_DATABASE_URL);
  const c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:4000,statement_timeout:5000});
  await c.connect();
  try{return await accountQuery(c,b,r,includeArt);}finally{await c.end();}
}
export async function accountQuery(c,b,r,includeArt){
    const fields=includeArt?`, p.payload,p.artwork_sha256,a.payload AS album_back,a.artwork_sha256 AS back_hash`:'';
    const joins=includeArt?`JOIN public.ajine_mystery_preview_projection p ON p.ownership_record_id=o.id::text AND p.registration_id=$3
      JOIN public.ajine_album_back_projection a ON a.ownership_record_id=o.id::text AND a.registration_id=$3`:'';
    return one(await c.query(`SELECT o.id::text AS owner_record,o.manifest_record_id::text AS release,
      o.nft_mint_transaction_hash AS mint_tx,o."Wallet_Address_" AS mint_wallet,
      o.cover_url,o.album_title,o.artist_name ${fields}
      FROM public.ownership_records o ${joins}
      JOIN public.player_manifests catalog ON catalog.id::text=o.manifest_record_id::text
        AND catalog.share_id=o.share_id AND catalog."coverUrl"=o.cover_url
      WHERE current_database()='directus_h9v5' AND o.id::text=$1 AND o.clerk_user_id=$2
      AND o.copy_id='BETA-'||$3::text AND 'COPY-'||o.copy_number::text=$4 AND 'ALBUM-BETA-'||o.share_id=$5
      AND o.ownership_status IN ('registered','beta_registered') AND o.burned::text='false'
      AND o."NFT_Status______"='minted' AND o.provenance_status='verified'
      AND o."Chain___"=$6 AND lower(o.nft_contract_address)=$7 AND o."NFT_Token_ID__"::text=$8`,
      [String(b.record_id),b.user_id,b.registration_id,b.copy_number,r.album_id,b.network,b.contract_address.toLowerCase(),b.token_id]));
}

async function readPinned(uri){
  const {url}=resolveBetaMetadataUrl(uri);
  const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
  check(response.ok);
  let size=0;
  const chunks=[];
  for await(const chunk of response.body){
    size+=chunk.length;
    check(size<=65536);
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString());
}

async function card(raw,m){
  check(raw?.assigned===true&&raw.finalized===true&&m?.assigned===true&&m.finalized===true&&
    present(m.serial)&&m.serial===raw.serial&&m.pairSha256===raw.artwork_sha256&&
    /^[a-f0-9]{64}$/.test(m.pairSha256)&&[m.releaseCode,m.characterCode,m.rarity].every(present));
  async function image(side){
    const v=raw[side];
    check(typeof v?.base64==='string'&&v.base64.length<=3000000&&v.sha256===m[side+'Sha256']);
    const result=await verifyImage(Buffer.from(v.base64,'base64'),v.sha256);
    check(result.mime===v.mime&&result.base64===v.base64);
    return result;
  }
  return {serial:m.serial,releaseCode:m.releaseCode,characterCode:m.characterCode,rarity:m.rarity,
    pairSha256:m.pairSha256,front:await image('front'),back:await image('back')};
}

function identity(b,r){
  return {requestId:b.request_id,registrationId:r.registration_id,ownershipRecordId:String(b.record_id),
    albumId:r.album_id,copyNumber:r.album_copy_number};
}
function token(r){
  return {network:r.polygon_network,contract:r.contract_address,tokenId:r.token_id,
    transaction:r.transaction_hash,confirmedAt:r.mint_confirmation_date,metadataUri:r.metadata_url};
}
function verifyFile(bundle,key,b,r,expected){
  check(bundle?.sha256===expected&&digest(bundle.file)===expected&&
    verify(null,Buffer.from(bundle.file),key,Buffer.from(bundle.signature,'base64')));
  const file=JSON.parse(bundle.file);
  check(file.format==='blockradius.eslab.v1'&&Object.entries(identity(b,r)).every(([k,v])=>file[k]===v)
    &&JSON.stringify(file.nft)===JSON.stringify(token(r)));
}

async function build(db,b,r,account,pinned,fetcher,mark){
  mark('artwork_records');
  const p=account.payload;
  check([account.release,account.cover_url,account.album_title,account.artist_name].every(present));
  const back=one(await db.query('SELECT * FROM public."Album_Back_Registry" WHERE registration_id=$1 FOR SHARE',[b.registration_id]));
  const assignment=one(await db.query('SELECT * FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1 FOR SHARE',[b.registration_id]));
  const a=buildAlbumBackReturn(back);
  check(p.schemaVersion==='ajine.permanent-mystery-artifact.v1'&&assignment.assembly_status==='verified'&&
    account.artwork_sha256===p.artwork_sha256&&account.back_hash===a.artwork_sha256&&
    account.album_back.artwork_sha256===a.artwork_sha256&&account.album_back.back_artwork===a.back_artwork);
  for(const item of [p,a,account.album_back,assignment]){
    check(item.registration_id===r.registration_id&&item.album_id===r.album_id&&item.copy_number===r.album_copy_number);
  }
  const m={serial:assignment.assignment_ref,characterCode:assignment.character_code,releaseCode:assignment.release_code,
    rarity:assignment.rarity_tier,pairSha256:assignment.artwork_pair_sha256,frontSha256:assignment.front_sha256,
    backSha256:assignment.back_sha256,assigned:true,finalized:true};
  // Only read immutable token metadata for corroboration. Never rebuild a live album manifest.
  mark('metadata');
  let metadata;
  if(r.metadata_url.startsWith('ipfs://')){
    metadata=await pinned(r.metadata_url);
    check(metadata.registrationId===r.registration_id&&metadata.albumId===r.album_id&&metadata.copyNumber===r.album_copy_number
      &&Object.entries(m).every(([k,v])=>metadata.mysteryCard?.[k]===v));
  }
  if(!metadata){
    const uri=new URL(r.metadata_url);
    check(uri.protocol==='https:'&&!uri.username&&!uri.password&&!uri.search&&!uri.hash&&!uri.port&&
      ['ajine-nft-api.onrender.com','thirdparty-tz9x.onrender.com'].includes(uri.hostname)&&
      (uri.pathname==='/beta/block-radius-copy/'+r.registration_id+'.json'||
       (r.registration_id==='6'&&uri.pathname==='/beta/block-radius-copy.json')));
  }
  mark('mystery');
  const mystery=await card(p,m);
  let bonus;
  if(p.secondChance||metadata?.secondChanceCard||p.card_count===3){
    mark('bonus');
    const extra=metadata?.secondChanceCard;
    check(p.card_count===3&&present(extra?.secondChanceSerial)&&extra.secondChanceSerial===p.secondChance?.secondChanceSerial&&extra.serial!==m.serial);
    bonus={...await card(p.secondChance,extra),secondChanceSerial:extra.secondChanceSerial};
  }
  mark('album_front');
  const albumFront=await accountCover(db,r.album_id,account,fetcher);
  mark('album_back');
  const albumBack=await albumBackImage(account.album_back.back_artwork);
  return JSON.stringify({
    format:'blockradius.eslab.v1',...identity(b,r),albumTitle:account.album_title,artist:account.artist_name,
    registeredAt:r.registration_date,edition:a.edition,rarity:a.rarity,nft:token(r),
    albumFront,
    albumBack,albumBackSourceSha256:a.artwork_sha256,
    mystery,...(bonus?{bonus}:{})
  });
}

// Caller holds the pending request lock and commits the file and ready marker together.
export async function stagePackage(db,b,r,request,{env=process.env,read=readAccount,pinned=readPinned,fetcher,mark=()=>{}}={}){
  mark('signing_key');
  check(r.mint_confirmation_date&&r.registration_date&&present(r.metadata_url)&&present(env.ESLAB_SIGNING_KEY_PEM));
  const key=createPrivateKey(env.ESLAB_SIGNING_KEY_PEM);
  check(key.asymmetricKeyType==='ed25519');
  const pub=createPublicKey(key);
  const ready=request.package_status==='ready';
  check(ready||request.package_status==='pending');
  mark('artwork_read');
  const account=await read(b,r,!ready,env);
  check(account.owner_record===String(b.record_id));
  const matchesMint=x=>x.mint_tx?.toLowerCase()===r.transaction_hash.toLowerCase() &&
    x.mint_wallet?.toLowerCase()===r.owner_wallet.toLowerCase();
  check(matchesMint(account));
  let sha=request.package_sha256;
  if(!ready){
    const file=await build(db,b,r,account,pinned,fetcher,mark);
    mark('sign_and_store');
    sha=digest(file);
    const bundle={file,sha256:sha,signature:sign(null,Buffer.from(file),key).toString('base64')};
    const manifest={exportId:request.id,requestedAt:request.created_at,schemaVersion:1,copyNumber:b.copy_number,complete:false,releaseEnabled:false,
      fileName:b.request_id+'.brx',eslab:bundle};
    const result=await db.query(`INSERT INTO ajine_private.export_holding_room(request_id,manifest)
      VALUES($1,$2::jsonb) ON CONFLICT(request_id) DO UPDATE
      SET manifest=ajine_private.export_holding_room.manifest || EXCLUDED.manifest
      WHERE ajine_private.export_holding_room.status='pending'
      AND NOT (ajine_private.export_holding_room.manifest ? 'eslab')`,[b.request_id,JSON.stringify(manifest)]);
    check(result.rowCount===1);
  }
  mark('stored_signature');
  const saved=one(await db.query(`SELECT manifest->'eslab' AS stored FROM ajine_private.export_holding_room
    WHERE request_id=$1 AND status='pending' AND manifest->>'releaseEnabled'='false' FOR SHARE`,[b.request_id]));
  verifyFile(saved.stored,pub,b,r,sha);
  if(!ready){
    // Recheck the live account after image decoding and before marking the file ready.
    mark('account_recheck');
    const current=await read(b,r,false,env);
    check(matchesMint(current));
    check(['owner_record','release','cover_url','album_title','artist_name'].every(k=>current[k]===account[k]));
    mark('ready_marker');
    const result=await db.query(`UPDATE ajine_private.export_requests
      SET package_ready_at=now(),package_sha256=$2
      WHERE id=$1 AND status='pending' AND package_status='pending' AND ownership_record_id=$3
      RETURNING package_status`,[b.request_id,sha,String(b.record_id)]);
    check(one(result).package_status==='ready');
  }
  return {requestId:b.request_id,status:'ready',sha256:sha,deliveryEnabled:false,execution_enabled:false};
}
