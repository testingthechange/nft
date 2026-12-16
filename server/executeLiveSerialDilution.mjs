import {randomUUID} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {planSubmittedSerialDilutionInTransaction} from './readSubmittedSerialDilutionPlan.mjs';
import {readDirectusDilutionAsset} from './macro/readDirectusDilutionAsset.mjs';
import {dilutionPairDigest,resolveMacroProductForRoot} from './macro/macroReplacementProduct.mjs';

const read=async(db,sql,args=[]) => (await db.query(sql,args)).rows;
async function readBlueprint(db,requestId){
 const rows=await read(db,`SELECT s.collection_code,s.requested_quantity,s.blueprint FROM ajine_private.serial_dilution_submissions s
 JOIN public."AJINE_Macro_Allocation_Requests" r ON r.id=s.request_id
 WHERE s.request_id=$1 AND r.allocation_status='serial_submitted' AND r.collection_code=s.collection_code AND r.requested_inventory_qty=s.requested_quantity
 AND r.confirmed_inventory_qty=0 AND r.macro_transfer_ref IS NULL AND r.scheduler_enabled=false
 AND NOT EXISTS(SELECT 1 FROM ajine_private.macro_dilution_batches b WHERE b.collection_code=s.collection_code)`,[requestId]);
 if(rows.length!==1||!Array.isArray(rows[0].blueprint)||!rows[0].blueprint.length)throw Error('LIVE_DILUTION_SEALED_REQUEST_REQUIRED');
 return rows[0];
}
async function readArtworkRows(db,requestId){
 return read(db,`SELECT c.collection_code,r.id::text AS release_id,r.release_code,r.rarity_tier,r.lifetime_max_supply,r.status,r.distribution_enabled,
 ch.id::text AS character_id,ch.character_code,ch.artwork::text AS front_artwork,ch.custom_back_artwork::text AS back_artwork,
 f.type AS front_type,f.filesize::text AS front_size,b.type AS back_type,b.filesize::text AS back_size,
 r.artwork::text AS release_artwork,r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,r.collection_serial_count
 FROM public."AJINE_Macro_Allocation_Requests" req JOIN public."AJINE_Master_Collections" c ON req.master_collection=c.id
 JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id JOIN public."AJINE_Master_Releases" r ON r.character=ch.id
 JOIN public.directus_files f ON f.id=ch.artwork JOIN public.directus_files b ON b.id=ch.custom_back_artwork
 WHERE req.id=$1 AND c.status='draft' AND c.distribution_enabled=false ORDER BY r.release_code`,[requestId]);
}
export function verifyLiveBlueprint(blueprint,artworkRows){
 const expected=blueprint?.blueprint;
 if(!Array.isArray(expected)||!Array.isArray(artworkRows)||expected.length!==artworkRows.length||!expected.length)throw Error('LIVE_DILUTION_ARTWORK_BLUEPRINT_COUNT');
 if(expected.reduce((n,r)=>n+Number(r.quantity),0)!==Number(blueprint.requested_quantity))throw Error('LIVE_DILUTION_BLUEPRINT_TOTAL_INVALID');
 for(const b of expected){
  const r=artworkRows.find(x=>x.release_code===b.releaseCode);
  if(!r||r.collection_code!==blueprint.collection_code||r.release_id!==b.releaseId||r.character_id!==b.characterId||r.character_code!==b.characterCode||
   r.rarity_tier!==b.rarityTier||Number(r.lifetime_max_supply)!==Number(b.quantity)||r.status!=='draft'||r.distribution_enabled!==false||
   r.front_artwork!==b.frontArtwork||!b.customBackArtwork||r.back_artwork!==b.customBackArtwork||
   (r.release_artwork!==null&&r.release_artwork!==r.front_artwork)||
   [r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,r.collection_serial_count].some(v=>v!==null))throw Error('LIVE_DILUTION_BLUEPRINT_DRIFT:'+b.releaseCode);
 }
 return true;
}
// Fetch actual bodies before the write transaction so Macro printing does not
// wait for network I/O while its inventory lock is held.
export async function prepareLiveDilutionArtwork(db,{requestId,token,fetcher}={}){
 const blueprint=await readBlueprint(db,requestId),artworkRows=await readArtworkRows(db,requestId);
 verifyLiveBlueprint(blueprint,artworkRows);
 const pairs=[];
 for(const r of artworkRows){
  const [f,b]=await Promise.all([readDirectusDilutionAsset({id:r.front_artwork,type:r.front_type,expectedBytes:r.front_size,token,fetcher}),
   readDirectusDilutionAsset({id:r.back_artwork,type:r.back_type,expectedBytes:r.back_size,token,fetcher})]);
  if(f.bytes.length>2250000||b.bytes.length>2250000)throw Error('LIVE_DILUTION_ARTWORK_EXCEEDS_DELIVERY_LIMIT');
  const pair={collectionCode:r.collection_code,releaseCode:r.release_code,characterCode:r.character_code,rarityTier:r.rarity_tier,
   frontArtwork:'directus-file:'+f.id,backArtwork:'directus-file:'+b.id,frontBytes:f.bytes,backBytes:b.bytes,frontSha256:f.sha256,backSha256:b.sha256};
  pairs.push({...pair,pairSha256:dilutionPairDigest(pair)});
 }
 return {blueprint,artworkRows,pairs};
}
async function stock(db){
 const [r]=await read(db,`SELECT coalesce(sum(net_units),0)::bigint AS n FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory' AND account_code='INVENTORY_ASSET'`);
 return Number(r.n);
}
// Directus is a read-only projection of the official journal/ledger. Refresh
// inside the same exchange transaction, using the established report guard.
async function refreshMacroReports(db,event,quantity){
 await db.query("SELECT pg_advisory_xact_lock(hashtextextended('ajine:macro:directus:report',0))");
 const rows=await read(db,`SELECT collection,note FROM public.directus_collections WHERE collection IN ('Macro_Journal','Macro_Ledger')`);
 if(rows.length!==2||rows.some(r=>!r.note?.startsWith('AJINE Macro report snapshot:')))throw Error('LIVE_DILUTION_REPORT_SCHEMA_REQUIRED');
 await db.query("SELECT set_config('ajine.macro_report_refresh','yes',true)");
 await db.query('DELETE FROM public."Macro_Journal"');
 await db.query(`INSERT INTO public."Macro_Journal"(id,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,refreshed_at)
  SELECT line_ref,transaction_id,accounting_scope,event_type,account_code,collection_code,release_ref,character_code,rarity_tier,debit_units,credit_units,source_reference,occurred_at,transaction_timestamp() FROM ajine_private.macro_official_journal`);
 await db.query('DELETE FROM public."Macro_Ledger"');
 await db.query(`INSERT INTO public."Macro_Ledger"(id,accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,refreshed_at)
  SELECT md5(jsonb_build_array(accounting_scope,account_code,collection_code,release_ref,rarity_tier)::text),accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units,transaction_timestamp() FROM ajine_private.macro_official_ledger`);
 await db.query("SELECT set_config('ajine.macro_report_refresh','no',true)");
 const [proof]=await read(db,`SELECT count(*)::int AS lines,sum(debit_units)::int AS debits,sum(credit_units)::int AS credits FROM public."Macro_Journal" WHERE transaction_id=$1`,[event]);
 if(proof.lines!==quantity*2||proof.debits!==quantity||proof.credits!==quantity)throw Error('LIVE_DILUTION_DIRECTUS_JOURNAL_READBACK_FAILED');
 const [ledger]=await read(db,`SELECT (SELECT count(*) FROM public."Macro_Ledger")=(SELECT count(*) FROM ajine_private.macro_official_ledger)
 AND NOT EXISTS(SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM ajine_private.macro_official_ledger
 EXCEPT SELECT accounting_scope,account_code,collection_code,release_ref,rarity_tier,debit_units,credit_units,net_units FROM public."Macro_Ledger") AS ok`);
 if(ledger.ok!==true)throw Error('LIVE_DILUTION_DIRECTUS_LEDGER_READBACK_FAILED');
}
// The only committing entry point. Caller explicitly opts in after deploying
// both consumers and installing the new guarded schema.
export async function executeLiveSerialDilution(db,{requestId,prepared,apply=false,random}={}){
 if(!Number.isSafeInteger(requestId)||requestId<1||!prepared)throw Error('LIVE_DILUTION_REQUEST_INVALID');
 await db.query('BEGIN');
 try{
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await db.query('SELECT id FROM public."AJINE_Macro_Allocation_Requests" WHERE id=$1 FOR UPDATE',[requestId]);
  await db.query(`SELECT r.id FROM public."AJINE_Macro_Allocation_Requests" req JOIN public."AJINE_Master_Collections" c ON c.id=req.master_collection
   JOIN public."AJINE_Characters" ch ON ch.master_collection=c.id JOIN public."AJINE_Master_Releases" r ON r.character=ch.id WHERE req.id=$1 FOR UPDATE OF r,ch,c`,[requestId]);
  const blueprint=await readBlueprint(db,requestId),artworkRows=await readArtworkRows(db,requestId);
  verifyLiveBlueprint(blueprint,artworkRows);
  if(!isDeepStrictEqual(blueprint,prepared.blueprint)||!isDeepStrictEqual(artworkRows,prepared.artworkRows)||prepared.pairs.length!==artworkRows.length)throw Error('LIVE_DILUTION_ARTWORK_CHANGED');
  const before=await stock(db);
  const legacyBefore=(await read(db,"SELECT count(*)::int AS n FROM ajine_private.macro_dilution_batches"))[0].n;
  const plan=await planSubmittedSerialDilutionInTransaction(db,{requestId,random});
  const event=randomUUID();
  await db.query("SELECT set_config('ajine.serial_dilution_live','yes',true)");
  for(const r of artworkRows){
   const p=prepared.pairs.find(x=>x.releaseCode===r.release_code);
   if(!p||p.frontArtwork!=='directus-file:'+r.front_artwork||p.backArtwork!=='directus-file:'+r.back_artwork||p.pairSha256!==dilutionPairDigest(p))throw Error('LIVE_DILUTION_ARTWORK_SNAPSHOT_INVALID');
   await db.query(`INSERT INTO ajine_private.dilution_artwork_snapshots(request_id,release_code,collection_code,character_code,rarity_tier,front_artwork,back_artwork,front_bytes,back_bytes,front_sha256,back_sha256,pair_sha256)
    VALUES($1,$2,$3,$4,$5,$6::uuid,$7::uuid,$8,$9,$10,$11,$12)`,[requestId,p.releaseCode,p.collectionCode,p.characterCode,p.rarityTier,r.front_artwork,r.back_artwork,p.frontBytes,p.backBytes,p.frontSha256,p.backSha256,p.pairSha256]);
   const prefix=plan.collectionCode+'-'+r.release_code,qty=Number(r.lifetime_max_supply);
   const u=await db.query(`UPDATE public."AJINE_Master_Releases" SET artwork=$2::uuid,collection_serial_prefix=$3,collection_serial_first=$4,collection_serial_last=$5,collection_serial_count=$6
    WHERE id=$1::uuid AND status='draft' AND distribution_enabled=false`,[r.release_id,r.front_artwork,prefix,prefix+'-000000001',prefix+'-'+String(qty).padStart(9,'0'),qty]);
   if(u.rowCount!==1)throw Error('LIVE_DILUTION_RELEASE_UPDATE_FAILED');
  }
  const data=plan.pairs.map(p=>({source_release:p.sourceReleaseCode,source_character:p.sourceCharacterCode,source_serial:p.sourceSerial,destination_release:p.destinationReleaseCode,destination_character:p.destinationCharacterCode,destination_serial:p.destinationSerial,destination_rarity:p.destinationRarity}));
  const insert=await db.query(`INSERT INTO public."Dilution_Serial_Log"(request_id,transaction_ref,source_collection,source_release,source_character,source_serial,source_rarity,destination_collection,destination_release,destination_character,destination_serial,destination_rarity,macro_intake_rarity)
   SELECT $1::integer,$2::uuid,'STREET-PHARAOHS',j.source_release,j.source_character,j.source_serial,'Common',$3::text,j.destination_release,j.destination_character,j.destination_serial,j.destination_rarity,'Common'
   FROM jsonb_to_recordset($4::jsonb) j(source_release text,source_character text,source_serial text,destination_release text,destination_character text,destination_serial text,destination_rarity text)`,[requestId,event,plan.collectionCode,JSON.stringify(data)]);
  if(insert.rowCount!==plan.quantity)throw Error('LIVE_SERIAL_DILUTION_LINEAGE_COUNT_FAILED');
  const update=await db.query(`UPDATE public."AJINE_Macro_Allocation_Requests" SET allocation_status='confirmed',confirmed_inventory_qty=$2,macro_transfer_ref=$3,executed_at=now()
   WHERE id=$1 AND allocation_status='serial_submitted' RETURNING allocation_status`,[requestId,plan.quantity,event]);
  if(update.rowCount!==1||update.rows[0].allocation_status!=='confirmed')throw Error('LIVE_SERIAL_DILUTION_CONFIRMATION_FAILED');
  // Force all deferred integrity guards now; failure rolls back the entire exchange.
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  const a=(await read(db,`SELECT count(*)::int AS lines,sum(debit_units)::int AS debits,sum(credit_units)::int AS credits,
   (sum(debit_units) FILTER(WHERE collection_code=$2))::int AS returned,
   (sum(credit_units) FILTER(WHERE collection_code='STREET-PHARAOHS'))::int AS supplied
   FROM ajine_private.macro_official_journal WHERE transaction_id=$1 AND accounting_scope='collection1_serial_inventory' AND event_type='DILUTION_SERIAL_CONVERSION'`,[event,plan.collectionCode]))[0];
  if(a.lines!==plan.quantity*2||a.debits!==plan.quantity||a.credits!==plan.quantity||a.returned!==plan.quantity||a.supplied!==plan.quantity||
   await stock(db)!==before||(await read(db,"SELECT count(*)::int AS n FROM ajine_private.macro_dilution_batches"))[0].n!==legacyBefore)throw Error('LIVE_DILUTION_ACCOUNTING_MISMATCH');
  // Exercise the production read adapter for one real serial of every release before commit.
  for(const p of prepared.pairs){
   const l=plan.pairs.find(x=>x.destinationReleaseCode===p.releaseCode);
   const {product,artwork}=await resolveMacroProductForRoot(db,{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:l.sourceReleaseCode,characterCode:l.sourceCharacterCode,rarityTier:'Common',cardSerialId:l.sourceSerial});
   if(product.cardSerialId!==l.destinationSerial||product.macroIntakeRarity!=='Common'||product.rarityTier!==l.destinationRarity||artwork.pairSha256!==p.pairSha256)throw Error('LIVE_DILUTION_PRODUCTION_READBACK_FAILED');
  }
  await refreshMacroReports(db,event,plan.quantity);
  await db.query(apply?'COMMIT':'ROLLBACK');
  return {apply,requestId,collectionCode:plan.collectionCode,transactionId:event,units:plan.quantity,sourceUnits:plan.quantity,replacementUnits:plan.quantity,
   uniqueSourceSerials:plan.quantity,uniqueDestinationSerials:plan.quantity,verifiedArtworkPairs:prepared.pairs.length,productionReadbackVerified:true,
   journal:a,directusJournalAndLedgerVerified:true,supplyBefore:before,supplyAfter:before,additionalMacroUnits:0,inventoryCompositionChanged:apply,confirmed:apply,rolledBack:!apply,legacyInventoryChanged:false,minted:false,arenaTriggered:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
