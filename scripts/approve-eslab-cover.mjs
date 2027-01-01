// Operator-only, one verified original per release. Never trust an export caller's bytes or URL.
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {digest,verifyImage} from '../server/eslabImages.mjs';
import {withMarketplaceDatabase} from '../server/marketplacePersistence.mjs';
const [share,manifest,file,approvedSha]=process.argv.slice(2);
const url=process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL;
if(!url||!/^share_[0-9]+$/.test(share)||!/^[1-9][0-9]*$/.test(manifest)||!file||!/^[a-f0-9]{64}$/.test(approvedSha))
  throw Error('Expected share ID, manifest record ID, original image path and approved SHA-256');
const bytes=await readFile(file);
await verifyImage(bytes,approvedSha);
const client=new pg.Client({connectionString:url,statement_timeout:5000,connectionTimeoutMillis:5000});
await client.connect();
try{
  const {rows}=await client.query(`SELECT DISTINCT o.cover_url FROM public.ownership_records o
    JOIN public.player_manifests m ON m.id::text=o.manifest_record_id::text
    AND m.share_id=o.share_id AND m."coverUrl"=o.cover_url
    WHERE current_database()='directus_h9v5' AND o.share_id=$1 AND o.manifest_record_id::text=$2`,[share,manifest]);
  if(rows.length!==1||!rows[0].cover_url?.trim())throw Error('ACCOUNT_COVER_IDENTITY_REQUIRED');
  const values=['ALBUM-BETA-'+share,manifest,digest(rows[0].cover_url),approvedSha,bytes];
  await withMarketplaceDatabase(async db=>{
    await db.query(`INSERT INTO ajine_private.eslab_album_fronts
      (album_id,manifest_record_id,source_sha256,artwork_sha256,artwork)
      VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,values);
    const proof=await db.query(`SELECT 1 FROM ajine_private.eslab_album_fronts
      WHERE album_id=$1 AND manifest_record_id=$2 AND source_sha256=$3 AND artwork_sha256=$4 AND artwork=$5`,values);
    if(proof.rowCount!==1)throw Error('ESLAB_APPROVED_COVER_CONFLICT');
  });
  console.log('Verified registered album cover',share,manifest,approvedSha);
}finally{await client.end();}
