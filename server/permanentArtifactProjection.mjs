import {createHash} from 'node:crypto';
const hash=b=>createHash('sha256').update(b).digest('hex');
export function permanentArtifactImage(bytes,sha){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>2250000||hash(bytes)!==sha)throw Error('PERMANENT_ARTIFACT_HASH_INVALID');
 const mime=bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!mime)throw Error('PERMANENT_ARTIFACT_MIME_INVALID');
 return {mime,base64:bytes.toString('base64'),sha256:sha};
}

// Single existing account projection, shared by Standard and Arena. No inventory writes.
// Exact conflict/readback semantics preserve every previously delivered artifact.
export async function persistPermanentArtifactProjection(payload,{env=process.env,apply=true,connect,arena=null}={}){
 const registrationId=payload?.registration_id;
 if(!/^[1-9][0-9]*$/.test(registrationId??'')||!/^ALBUM-BETA-share_[0-9]+$/.test(payload?.album_id??'')||!/^COPY-BETA-[1-9][0-9]*$/.test(payload?.copy_number??'')||!/^[a-f0-9]{64}$/.test(payload?.artwork_sha256??'')||payload.assigned!==true||payload.finalized!==true)throw Error('PERMANENT_ARTIFACT_IDENTITY_REQUIRED');
 if(arena&&(!Number.isSafeInteger(arena.slotNumber)||arena.slotNumber<1||!/^arena-po-[a-f0-9]{64}$/.test(arena.purchaseOrderId??'')||typeof arena.manifestId!=='string'||!arena.manifestId||payload.arena_purchase_order_id!==arena.purchaseOrderId||payload.arena_slot_number!==arena.slotNumber))throw Error('ARENA_ARTIFACT_IDENTITY_REQUIRED');
 const c=connect?await connect():await (async()=>{const url=apply?env.AJINE_COMMERCIAL_WRITE_DATABASE_URL:(env.AJINE_COMMERCIAL_WRITE_DATABASE_URL||env.AJINE_COMMERCIAL_READONLY_DATABASE_URL);if(!url)throw Error('COMMERCIAL_ARTIFACT_DATABASE_REQUIRED');const {default:pg}=await import('pg');const c=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:15000});await c.connect();return c;})();
 try{
 await c.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
 const owner=(await c.query(`SELECT o.id::text AS id FROM public.ajine_sandbox_registrations s JOIN public.ownership_records o ON o.share_id=s.share_id AND o.clerk_user_id=s.clerk_user_id AND o.copy_number::text='BETA-'||s.copy_number::text AND o.copy_id='BETA-'||s.id::text WHERE s.id::text=$1 AND 'ALBUM-BETA-'||s.share_id=$2 AND 'COPY-BETA-'||s.copy_number::text=$3 AND o.ownership_status='beta_registered'`+
 (arena?` AND s.arena_slot_number=$4 AND s.arena_gathering_inspected_at IS NOT NULL AND EXISTS(
 SELECT 1 FROM public.ajine_album_arena_ledger l JOIN public.ajine_album_arena_drop_allocations d ON d.album_id=l.album_id AND d.manifest_id=l.manifest_id
 WHERE l.album_id=$2 AND l.manifest_id=$6 AND l.reservations_frozen_at IS NOT NULL AND l.arena_purchase_order->>'purchaseOrderId'=$5 AND d.gathering_inspected_at IS NOT NULL
 AND EXISTS(SELECT 1 FROM jsonb_array_elements(d.assignments) a WHERE a->>'slotNumber'=s.arena_slot_number::text AND a->>'copyNumber'=s.copy_number::text AND a->>'orderId'=s.order_number AND a->>'paid'='true'))`:' AND s.arena_slot_number=0')+
 (apply?' FOR UPDATE OF o':''),[registrationId,payload.album_id,payload.copy_number,...(arena?[arena.slotNumber,arena.purchaseOrderId,arena.manifestId]:[])])).rows;
 if(owner.length!==1)throw Error('PERMANENT_ARTIFACT_OWNER_REQUIRED');
 if(apply)await c.query('INSERT INTO public.ajine_mystery_preview_projection(registration_id,ownership_record_id,artwork_sha256,payload) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (registration_id) DO NOTHING',[registrationId,owner[0].id,payload.artwork_sha256,JSON.stringify(payload)]);
 const proof=(await c.query('SELECT 1 FROM public.ajine_mystery_preview_projection WHERE registration_id=$1 AND ownership_record_id=$2 AND artwork_sha256=$3 AND payload=$4::jsonb',[registrationId,owner[0].id,payload.artwork_sha256,JSON.stringify(payload)])).rows;
 if(apply&&proof.length!==1)throw Error('PERMANENT_ARTIFACT_PROJECTION_CONFLICT');
 if(arena&&!apply){
 const backs=(await c.query('SELECT artwork_sha256,payload FROM public.ajine_album_back_projection WHERE registration_id=$1 AND ownership_record_id=$2',[registrationId,owner[0].id])).rows;
 const b=backs[0]?.payload;
 if(backs.length!==1||b?.registration_id!==registrationId||b?.album_id!==payload.album_id||b?.copy_number!==payload.copy_number||typeof b?.back_artwork!=='string'||!b.back_artwork||b.artwork_sha256!==backs[0].artwork_sha256||hash(Buffer.from(b.back_artwork))!==b.artwork_sha256)throw Error('ARENA_ALBUM_BACK_DELIVERY_REQUIRED');
 }
 await c.query('COMMIT');
 return {registrationId,copyNumber:payload.copy_number,serial:payload.serial,delivered:proof.length===1,apply,inventoryChanged:false,minted:false};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
}
