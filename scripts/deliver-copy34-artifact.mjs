import pg from 'pg';
import {createHash} from 'node:crypto';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_COPY34_DELIVERY!=='YES')throw Error('CONFIRM_REQUIRED');
const nu=process.env.AJINE_CAMPAIGN_DATABASE_URL,cu=process.env.AJINE_COMMERCIAL_WRITE_DATABASE_URL;
if(!nu||!cu)throw Error('DATABASE_URLS_REQUIRED');
const n=new pg.Client({connectionString:nu}),c=new pg.Client({connectionString:cu});
const pair='4198af8364bc519714e812bc9a680633f77af86c20eb3f5ee74d37ed5df93c09';
const serial='TEST-ONLY-STREET-PHARAOHS-GLOBAL-MACRO-I-SLOT-12-008541196';
function image(b,h){
 if(!Buffer.isBuffer(b)||b.length>2250000||createHash('sha256').update(b).digest('hex')!==h)throw Error('IMAGE_HASH_MISMATCH');
 const mime=b.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!mime)throw Error('UNSUPPORTED_IMAGE');
 return {mime,base64:b.toString('base64')};
}
try{
 await n.connect();await c.connect();
 await n.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 await c.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await n.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres'||(await c.query('SELECT current_database() AS name')).rows[0].name!=='directus_h9v5')throw Error('DATABASE_MISMATCH');
 const rows=(await n.query(`SELECT s.front_bytes,s.back_bytes,r.front_sha256,r.back_sha256 FROM ajine_private.test_mystery_artwork_snapshots s JOIN public."Mystery_Card_Preview_Registry" r ON r.registration_id=s.registration_id AND r.assignment_ref=s.assignment_ref AND r.artwork_pair_sha256=s.pair_sha256 WHERE s.registration_id='34' AND s.assignment_ref=$1 AND s.pair_sha256=$2 AND r.assembly_status='test_verified' AND r.status='test_preview' AND r.album_id='ALBUM-BETA-share_568240' AND r.copy_number='COPY-BETA-1' AND r.character_code='AJINE-11'`,[serial,pair])).rows;
 if(rows.length!==1)throw Error('VERIFIED_ASSEMBLY_REQUIRED');
 const r=rows[0],fh='0ad6c464a7e496b9cdf7da35da265ff5351610ebde705353f9fd304a7f8063c1',bh='b2e548b7787e51a781ff0fe625c70daee5b47bd7116a020f65e15a0d28d7a76b';
 if(r.front_sha256!==fh||r.back_sha256!==bh)throw Error('EXPECTED_HASH_MISMATCH');
 const payload={schemaVersion:'ajine.copy34-artifact.v1',registration_id:'34',album_id:'ALBUM-BETA-share_568240',copy_number:'COPY-BETA-1',artwork_sha256:pair,front:image(r.front_bytes,fh),back:image(r.back_bytes,bh)};
 const owners=(await c.query(`SELECT o.id::text AS id FROM public.ajine_sandbox_registrations s JOIN public.ownership_records o ON o.share_id=s.share_id AND o.clerk_user_id=s.clerk_user_id AND o.copy_number::text='BETA-'||s.copy_number::text AND o.copy_id='BETA-'||s.id::text WHERE s.id::text='34' AND s.share_id='share_568240' AND s.copy_number::text='1' AND o.ownership_status='beta_registered'`)).rows;
 if(owners.length!==1)throw Error('EXACT_OWNER_REQUIRED');
 const owner=owners[0].id;
 if(apply){
 await c.query('INSERT INTO public.ajine_mystery_preview_projection (registration_id,ownership_record_id,artwork_sha256,payload) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (registration_id) DO NOTHING',['34',owner,pair,JSON.stringify(payload)]);
 const check=(await c.query('SELECT 1 FROM public.ajine_mystery_preview_projection WHERE registration_id=$1 AND ownership_record_id=$2 AND artwork_sha256=$3 AND payload=$4::jsonb',['34',owner,pair,JSON.stringify(payload)])).rows;
 if(check.length!==1)throw Error('DELIVERY_CONFLICT');
 }
 await n.query('COMMIT');await c.query('COMMIT');
 console.log(JSON.stringify({registrationId:'34',testOnly:true,imagesVerified:2,delivered:apply,inventoryChanged:false,mintAuthorized:false}));
}catch(e){await c.query('ROLLBACK').catch(()=>{});await n.query('ROLLBACK').catch(()=>{});throw e;}finally{await Promise.allSettled([n.end(),c.end()]);}
