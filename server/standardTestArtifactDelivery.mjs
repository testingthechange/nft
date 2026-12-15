import pg from 'pg';
import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
function image(bytes,sha){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>2250000||hash(bytes)!==sha)throw Error('TEST_ARTIFACT_HASH_INVALID');
 const mime=bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!mime)throw Error('TEST_ARTIFACT_MIME_INVALID');
 return {mime,base64:bytes.toString('base64'),sha256:sha};
}
export async function deliverStandardTestArtifact({identity,serial,card,env=process.env}){
 const id=identity.registrationId;
 if(env.AJINE_STANDARD_REAL_COMMON_TEST!=='true'||env.AJINE_STANDARD_GATHERING_PING!=='true'||env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID!==id||Number(id)<=34||!serial.startsWith('TEST-ONLY-')||['AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_ALBUM_STANDARD_MINT_ENABLED','AJINE_ALBUM_ARENA_MINT_ENABLED'].some(k=>env[k]!=='false'))throw Error('TEST_DELIVERY_GUARD');
 const p=card.pair;
 const front=image(card.frontBytes,p.frontSha256),back=image(card.backBytes,p.backSha256);
 const n=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL}),c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_WRITE_DATABASE_URL});
 if(!env.AJINE_CAMPAIGN_DATABASE_URL||!env.AJINE_COMMERCIAL_WRITE_DATABASE_URL)throw Error('TEST_DELIVERY_DATABASE_REQUIRED');
 try{
 await n.connect();await c.connect();
 if((await n.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres'||(await c.query('SELECT current_database() AS name')).rows[0].name!=='directus_h9v5')throw Error('TEST_DELIVERY_DATABASE_MISMATCH');
 await n.query('BEGIN');
 await n.query("SELECT pg_advisory_xact_lock(hashtext($1))",['test-artifact:'+id]);
 await n.query('INSERT INTO ajine_private.test_mystery_artwork_snapshots(assignment_ref,registration_id,character_code,pair_sha256,pair_data,front_bytes,back_bytes) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING',[serial,id,p.characterCode,p.pairSha256,JSON.stringify(p),card.frontBytes,card.backBytes]);
 const stored=(await n.query('SELECT * FROM ajine_private.test_mystery_artwork_snapshots WHERE registration_id=$1',[id])).rows;
 if(stored.length!==1||stored[0].assignment_ref!==serial||stored[0].pair_sha256!==p.pairSha256||hash(stored[0].front_bytes)!==front.sha256||hash(stored[0].back_bytes)!==back.sha256)throw Error('TEST_SNAPSHOT_CONFLICT');
 await n.query('COMMIT');
 await c.query('BEGIN');
 const owners=(await c.query(`SELECT o.id::text AS id FROM public.ajine_sandbox_registrations s JOIN public.ownership_records o ON o.share_id=s.share_id AND o.clerk_user_id=s.clerk_user_id AND o.copy_number::text='BETA-'||s.copy_number::text AND o.copy_id='BETA-'||s.id::text WHERE s.id::text=$1 AND 'ALBUM-BETA-'||s.share_id=$2 AND 'COPY-BETA-'||s.copy_number::text=$3 AND s.arena_slot_number=0 AND o.ownership_status='beta_registered'`,[id,identity.albumId,identity.copyNumber])).rows;
 if(owners.length!==1)throw Error('TEST_DELIVERY_OWNER_REQUIRED');
 const payload={schemaVersion:'ajine.standard-test-artifact.v1',registration_id:id,album_id:identity.albumId,copy_number:identity.copyNumber,serial,artwork_sha256:p.pairSha256,front,back};
 await c.query('INSERT INTO public.ajine_mystery_preview_projection(registration_id,ownership_record_id,artwork_sha256,payload) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (registration_id) DO NOTHING',[id,owners[0].id,p.pairSha256,JSON.stringify(payload)]);
 if((await c.query('SELECT 1 FROM public.ajine_mystery_preview_projection WHERE registration_id=$1 AND ownership_record_id=$2 AND artwork_sha256=$3 AND payload=$4::jsonb',[id,owners[0].id,p.pairSha256,JSON.stringify(payload)])).rows.length!==1)throw Error('TEST_DELIVERY_CONFLICT');
 await c.query('COMMIT');
 return {delivered:true,registrationId:id,testOnly:true};
 }catch(e){await Promise.allSettled([n.query('ROLLBACK'),c.query('ROLLBACK')]);throw e;}finally{await Promise.allSettled([n.end(),c.end()]);}
}
