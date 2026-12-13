import {createHash} from 'node:crypto';
import {buildMacroCollectionBlueprint} from './macroCollectionBlueprint.mjs';
// Trusted server-side inputs only. No public route or production caller.
export async function executeMacroBlueprint({request,collections,characters,releases,rootReleaseId,approvedDigest,client,apply=false}){
 const b=buildMacroCollectionBlueprint(request,collections,characters,releases);
 const source=collections.find(c=>c.collection_code===b.sourceCollectionCode);
 const root=releases.find(r=>r.id===rootReleaseId);
 const character=characters.find(c=>c.id===root?.character);
 if(!root||character?.master_collection!==source.id||root.rarity_tier!==b.macroRarity)throw Error('ROOT_BLUEPRINT_MISMATCH');
 const digest=createHash('sha256').update(JSON.stringify({b,rootReleaseId,sourceId:source.id,characterCode:character.character_code})).digest('hex');
 const hex=createHash('sha256').update(JSON.stringify([b.editionCode,b.requestCode])).digest('hex').slice(0,32);
 const eventId=hex.slice(0,8)+'-'+hex.slice(8,12)+'-'+hex.slice(12,16)+'-'+hex.slice(16,20)+'-'+hex.slice(20);
 if(!apply)return {...b,eventId,digest,rootReleaseId};
 if(approvedDigest!==digest)throw Error('APPROVED_BLUEPRINT_MISMATCH');
 // Caller must supply a dedicated PostgreSQL client, not a pool.
 await client.query('BEGIN');
 try{
  const {rows}=await client.query(`SELECT s.edition_code,s.rarity_tier,i.collection_id,i.character_code,e.collection_code FROM ajine_private.mystery_release_supply s JOIN ajine_private.macro_root_release_identity i ON i.release_id=s.release_id AND i.edition_code=s.edition_code JOIN ajine_private.macro_edition_roots e ON e.edition_code=i.edition_code AND e.collection_id=i.collection_id WHERE s.release_id=$1 FOR UPDATE OF s`,[rootReleaseId]);
  if(rows.length!==1||rows[0].edition_code!==b.editionCode||rows[0].rarity_tier!==b.macroRarity||rows[0].collection_id!==source.id||rows[0].collection_code!==b.sourceCollectionCode||rows[0].character_code!==character.character_code)throw Error('ROOT_LEDGER_MISMATCH');
  const approval=await client.query(`SELECT event_id FROM ajine_private.macro_allocation_approvals WHERE event_id=$1 AND source_release=$2 AND collection_code=$3 AND quantity=$4 AND releases=$5::jsonb AND blueprint_digest=$6 FOR SHARE`,[eventId,rootReleaseId,b.collectionCode,b.quantity,JSON.stringify(b.releases),digest]);
  if(approval.rows.length!==1)throw Error('TRUSTED_APPROVAL_MISMATCH');
  const result=await client.query('SELECT ajine_private.inject_macro_batch($1::uuid,$2::uuid,$3::text,$4::jsonb) AS quantity',[eventId,rootReleaseId,b.collectionCode,JSON.stringify(b.releases)]);
  if(String(result.rows[0]?.quantity)!==String(b.quantity))throw Error('BATCH_READBACK_MISMATCH');
  await client.query('COMMIT');
  return {...b,eventId,digest,rootReleaseId,authorized:true,inventoryChanged:true,confirmationWriteback:false};
 }catch(error){await client.query('ROLLBACK');throw error;}
}
