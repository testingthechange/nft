import {digest,verifyImage} from './eslabImages.mjs';

const origin='https://block-7306-player.s3.us-west-1.amazonaws.com';
const max=2250000;
function check(ok){
  if(!ok)throw Error('ESLAB_ACCOUNT_COVER_HELD');
}

// Only fetch a registered project object. Never accept an export caller's URL.
export async function fetchCover(album,url,fetcher=fetch){
  const project=/^ALBUM-BETA-share_([0-9]+)$/.exec(album)?.[1];
  const prefix=origin+'/storage/projects/'+project+'/cover/';
  check(project && typeof url==='string' && url.length<=2048 && url.startsWith(prefix));
  const parts=url.slice(prefix.length).split('/');
  check(parts.every(x=>/^[A-Za-z0-9._-]+$/.test(x) && x!=='.' && x!=='..'));
  const response=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(8000)});
  const size=response.headers.get('content-length');
  if(response.status!==200 || !response.body || (size!==null && !(Number(size)>0 && Number(size)<=max))){
    await response.body?.cancel();
    throw Error('ESLAB_ACCOUNT_COVER_HELD');
  }
  const chunks=[];
  let length=0;
  for await(const chunk of response.body){
    length+=chunk.length;
    check(length<=max);
    chunks.push(chunk);
  }
  check(length>0 && (size===null || Number(size)===length));
  return Buffer.concat(chunks);
}

export async function accountCover(db,album,account,fetcher){
  const args=[album,account.release];
  const source=digest(account.cover_url);
  const find=async()=> (await db.query(`SELECT source_sha256,artwork_sha256,artwork
    FROM ajine_private.eslab_album_fronts WHERE album_id=$1 AND manifest_record_id=$2`,args)).rows[0];
  let row=await find();
  if(!row){
    const bytes=await fetchCover(album,account.cover_url,fetcher);
    const sha=digest(bytes);
    await verifyImage(bytes,sha);
    await db.query(`INSERT INTO ajine_private.eslab_album_fronts
      (album_id,manifest_record_id,source_sha256,artwork_sha256,artwork)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,[...args,source,sha,bytes]);
    row=await find();
    check(row?.artwork_sha256===sha);
  }
  check(row.source_sha256===source);
  return verifyImage(Buffer.from(row.artwork),row.artwork_sha256);
}
