import {createHash} from 'node:crypto';
import {resolveMacroProductForRoot} from './macro/macroReplacementProduct.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
function image(bytes,sha){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>2250000||hash(bytes)!==sha)throw Error('PERMANENT_ARTIFACT_HASH_INVALID');
 const mime=bytes.subarray(0,3).equals(Buffer.from([255,216,255]))?'image/jpeg':bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))?'image/png':bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP'?'image/webp':null;
 if(!mime)throw Error('PERMANENT_ARTIFACT_MIME_INVALID');
 return {mime,base64:bytes.toString('base64'),sha256:sha};
}
// Delivery of the existing confirmed assignment only. Never allocates, prints or mints.
export async function deliverStandardPermanentArtifact(db,{registrationId,env=process.env,apply=true,connect}={}){
 if(!/^[1-9][0-9]*$/.test(registrationId||''))throw Error('PERMANENT_REGISTRATION_REQUIRED');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
 const {rows}=await db.query('SELECT p.* FROM public."Mystery_Card_Preview_Registry" p JOIN public."Abum_Registration" r ON r.registration_id=p.registration_id AND r.album_id=p.album_id AND r.album_copy_number=p.copy_number WHERE p.registration_id=$1 AND p.assembly_status=$2 AND r.registration_status=$2',[registrationId,'verified']);
 const p=rows[0];
 if(rows.length!==1||typeof p.assignment_ref!=='string'||!p.release_code)throw Error('PERMANENT_ASSEMBLY_REQUIRED');
 const event='macro-print:'+JSON.stringify(['standard-mystery',registrationId,p.album_id,p.copy_number]);
 const journal=(await db.query("SELECT card_serial_id,release_code,character_code,rarity_tier FROM ajine_private.collection1_inventory_journal WHERE event_key=$1 AND event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET'",[event])).rows;
 if(journal.length!==1)throw Error('PERMANENT_JOURNAL_MISMATCH');
 const j=journal[0],{product,artwork:a}=await resolveMacroProductForRoot(db,{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:j.release_code,characterCode:j.character_code,rarityTier:j.rarity_tier,cardSerialId:j.card_serial_id});
 if(product.cardSerialId!==p.assignment_ref||product.releaseCode!==p.release_code||product.characterCode!==p.character_code||product.rarityTier!==p.rarity_tier)throw Error('PERMANENT_JOURNAL_MISMATCH');
 if(a.cardSerialId!==p.assignment_ref||a.pairSha256!==p.artwork_pair_sha256||a.frontSha256!==p.front_sha256||a.backSha256!==p.back_sha256||a.characterCode!==p.character_code)throw Error('PERMANENT_ARTWORK_IDENTITY_MISMATCH');
 const payload={schemaVersion:'ajine.permanent-mystery-artifact.v1',registration_id:registrationId,album_id:p.album_id,copy_number:p.copy_number,serial:p.assignment_ref,
 ...(product.collectionCode==='STREET-PHARAOHS'?{}:{collection_code:product.collectionCode,release_code:product.releaseCode}),
 artwork_sha256:p.artwork_pair_sha256,front:image(a.frontBytes,p.front_sha256),back:image(a.backBytes,p.back_sha256),assigned:true,finalized:true};
 const c=connect?await connect():await (async()=>{if(!env.AJINE_COMMERCIAL_WRITE_DATABASE_URL)throw Error('COMMERCIAL_ARTIFACT_DATABASE_REQUIRED');const {default:pg}=await import('pg');const c=new pg.Client({connectionString:env.AJINE_COMMERCIAL_WRITE_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});await c.connect();return c;})();
 try{
 await c.query(apply?'BEGIN':'BEGIN READ ONLY');
 if((await c.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
 const owner=(await c.query(`SELECT o.id::text AS id FROM public.ajine_sandbox_registrations s JOIN public.ownership_records o ON o.share_id=s.share_id AND o.clerk_user_id=s.clerk_user_id AND o.copy_number::text='BETA-'||s.copy_number::text AND o.copy_id='BETA-'||s.id::text WHERE s.id::text=$1 AND 'ALBUM-BETA-'||s.share_id=$2 AND 'COPY-BETA-'||s.copy_number::text=$3 AND s.arena_slot_number=0 AND o.ownership_status='beta_registered'`+(apply?' FOR UPDATE OF o':''),[registrationId,p.album_id,p.copy_number])).rows;
 if(owner.length!==1)throw Error('PERMANENT_ARTIFACT_OWNER_REQUIRED');
 if(apply)await c.query('INSERT INTO public.ajine_mystery_preview_projection(registration_id,ownership_record_id,artwork_sha256,payload) VALUES ($1,$2,$3,$4::jsonb) ON CONFLICT (registration_id) DO NOTHING',[registrationId,owner[0].id,p.artwork_pair_sha256,JSON.stringify(payload)]);
 const proof=(await c.query('SELECT 1 FROM public.ajine_mystery_preview_projection WHERE registration_id=$1 AND ownership_record_id=$2 AND artwork_sha256=$3 AND payload=$4::jsonb',[registrationId,owner[0].id,p.artwork_pair_sha256,JSON.stringify(payload)])).rows;
 if(apply&&proof.length!==1)throw Error('PERMANENT_ARTIFACT_PROJECTION_CONFLICT');
 await c.query('COMMIT');
 return {registrationId,copyNumber:p.copy_number,serial:p.assignment_ref,delivered:proof.length===1,apply,inventoryChanged:false,minted:false};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{await c.end();}
}
