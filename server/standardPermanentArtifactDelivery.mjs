import {permanentArtifactImage as image,persistPermanentArtifactProjection} from './permanentArtifactProjection.mjs';
import {resolveMacroProductForRoot} from './macro/macroReplacementProduct.mjs';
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
 return persistPermanentArtifactProjection(payload,{env,apply,connect});
}
