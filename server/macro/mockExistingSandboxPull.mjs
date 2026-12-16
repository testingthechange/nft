// Read-only test of a confirmed legacy dilution's declared destination serials.
// This is not a live selector, serial lineage migration, reservation or mint.
import {createHmac} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {SANDBOX_REPAIR as s} from '../repairSandboxDilutionMetadata.mjs';
import {createMockMacroFulfillment} from './mockMacroFulfillment.mjs';
const expected=[['SBX-01','Legendary',1],['SBX-02','Ultra Rare',4],['SBX-03','Medium Rare',10],['SBX-04','Rare',25],['SBX-05','Uncommon',60]];
const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
const image=(t,b)=>['image/png','image/jpeg','image/webp','image/gif','image/avif'].includes(t)&&Number.isSafeInteger(Number(b))&&Number(b)>0;
const localSecret='MOCK-EXISTING-SANDBOX-ONLY-NOT-A-CREDENTIAL';
const serial=(p,i)=>p+'-'+String(i).padStart(9,'0');

export const MOCK_STATE_SQL=`SELECT r.allocation_status,r.confirmed_inventory_qty,r.requested_inventory_qty,r.macro_transfer_ref::text,r.scheduler_enabled,
 b.quantity AS posted_quantity,
 (SELECT count(*)::int FROM ajine_private.macro_official_journal j WHERE j.transaction_id=b.event_id AND j.accounting_scope='legacy_macro_supply' AND j.event_type='DILUTION_CONFIRMED') AS journal_lines,
 (SELECT sum(j.credit_units) FROM ajine_private.macro_official_journal j WHERE j.transaction_id=b.event_id AND j.collection_code='STREET-PHARAOHS' AND j.account_code='DILUTION_SOURCE' AND j.rarity_tier='Common') AS common_credits,
 (SELECT sum(j.debit_units) FROM ajine_private.macro_official_journal j WHERE j.transaction_id=b.event_id AND j.collection_code=$2 AND j.account_code='DILUTION_DESTINATION') AS destination_debits,
 (SELECT count(*)::int FROM public."Dilution_Serial_Log" l WHERE l.request_id=r.id OR l.destination_collection=$2 OR l.transaction_ref=b.event_id) AS historical_lineage_rows
 FROM public."AJINE_Macro_Allocation_Requests" r JOIN ajine_private.macro_dilution_batches b ON b.event_id::text=r.macro_transfer_ref::text
 WHERE r.id=$1 AND r.collection_code=$2 AND r.source_collection_code='STREET-PHARAOHS' AND b.collection_code=$2 AND b.event_id=$3`;

export const MOCK_RELEASES_SQL=`SELECT r.id::text AS release_id,r.release_code,ch.character_code,b.collection_rarity,b.quantity,
 r.collection_serial_prefix,r.collection_serial_first,r.collection_serial_last,r.collection_serial_count,r.artwork::text AS release_artwork,
 ch.artwork::text AS front_artwork,ch.custom_back_artwork::text AS back_artwork,f.type AS front_type,f.filesize::text AS front_bytes,back.type AS back_type,back.filesize::text AS back_bytes,
 stock.lifetime_max_supply AS supply_quantity,stock.reserved_count,stock.confirmed_count,r.distribution_enabled,c.distribution_enabled AS collection_distribution_enabled,
 r.status,r.rarity_tier
 FROM ajine_private.macro_dilution_batch_releases b JOIN public."AJINE_Master_Releases" r ON r.id=b.release_id
 JOIN public."AJINE_Characters" ch ON ch.id=r.character JOIN public."AJINE_Master_Collections" c ON c.id=ch.master_collection
 JOIN public.directus_files f ON f.id=ch.artwork JOIN public.directus_files back ON back.id=ch.custom_back_artwork
 JOIN ajine_private.mystery_release_supply stock ON stock.release_id=r.id
 WHERE b.event_id=$1 AND c.collection_code=$2 ORDER BY ch.character_code`;

export async function readExistingSandboxMockState(db){
 const state=await db.query(MOCK_STATE_SQL,[s.requestId,s.collectionCode,s.eventId]);
 if(state.rows.length!==1)throw Error('EXISTING_SANDBOX_CONFIRMATION_REQUIRED');
 const releases=await db.query(MOCK_RELEASES_SQL,[s.eventId,s.collectionCode]);
 return {confirmation:state.rows[0],releases:releases.rows};
}

export function buildExistingSandboxMockInventory({confirmation:c,releases}={}){
 if(!c||c.allocation_status!=='confirmed'||c.macro_transfer_ref!==s.eventId||c.scheduler_enabled!==false||
  Number(c.confirmed_inventory_qty)!==100||Number(c.requested_inventory_qty)!==100||Number(c.posted_quantity)!==100||
  Number(c.journal_lines)!==7||Number(c.common_credits)!==100||Number(c.destination_debits)!==100||Number(c.historical_lineage_rows)!==0)
  throw Error('EXISTING_DILUTION_JOURNAL_OR_SCOPE_MISMATCH');
 if(!Array.isArray(releases)||releases.length!==5||new Set(releases.map(r=>r.release_id)).size!==5)throw Error('SANDBOX_MOCK_RELEASE_SET_MISMATCH');
 const inventory=expected.flatMap(([code,rarity,qty])=>{
  const r=releases.find(x=>x.character_code===code);
  const releaseCode=code+'-R1',prefix=s.collectionCode+'-'+releaseCode;
  if(!r||!uuid(r.release_id)||r.release_code!==releaseCode||r.rarity_tier!==rarity||r.collection_rarity!==rarity||Number(r.quantity)!==qty||Number(r.supply_quantity)!==qty||
    Number(r.collection_serial_count)!==qty||r.collection_serial_prefix!==prefix||r.collection_serial_first!==serial(prefix,1)||r.collection_serial_last!==serial(prefix,qty)||
    !uuid(r.front_artwork)||!uuid(r.back_artwork)||r.release_artwork!==r.front_artwork||!image(r.front_type,r.front_bytes)||!image(r.back_type,r.back_bytes)||
    r.status!=='draft'||r.distribution_enabled!==false||r.collection_distribution_enabled!==false||Number(r.reserved_count)!==0||Number(r.confirmed_count)!==0)
   throw Error('SANDBOX_MOCK_ARTWORK_OR_SERIAL_NOT_READY:'+code);
  // Macro intake is Common. Collection rarity is independent and travels with the returned product.
  return Array.from({length:qty},(_,i)=>Object.freeze({serial:serial(prefix,i+1),rarity:'Common',collectionRarity:rarity,characterCode:code,
   collectionCode:s.collectionCode,releaseCode,releaseId:r.release_id,frontArtwork:r.front_artwork,backArtwork:r.back_artwork}));
 });
 if(inventory.length!==100||new Set(inventory.map(r=>r.serial)).size!==100)throw Error('SANDBOX_MOCK_SERIAL_RECONCILIATION_FAILED');
 return inventory;
}
export async function runExistingSandboxMockPull(state,{random,includeMockCards=false}={}){
 const inventory=buildExistingSandboxMockInventory(state);
 const reference=serial=>'MOCK-'+createHmac('sha256',localSecret).update(serial).digest('hex');
 const byRef=new Map(inventory.map(card=>[reference(card.serial),card]));
 const macro=createMockMacroFulfillment({inventory,secret:localSecret,random});
 const commonRequest={requestId:'mock-sandbox-common',count:10,selection:'common'};
 const normalRequest={requestId:'mock-sandbox-normal',count:90,selection:'normal'};
 const common=await macro.requestMacro(commonRequest),normal=await macro.requestMacro(normalRequest);
 const replay=await macro.requestMacro(commonRequest);
 if(!isDeepStrictEqual(replay,common))throw Error('MOCK_REPLAY_FAILED');
 const returned=[...common.cards,...normal.cards].map(c=>{
  const original=byRef.get(c.cardRef);
  if(!original||c.reserved!==true||c.rarity!=='Common'||original.rarity!==c.rarity)throw Error('MOCK_DILUTED_PRODUCT_HANDOFF_FAILED');
  return {...original,cardRef:c.cardRef};
 });
 const rarityCounts=Object.fromEntries(expected.map(([,rarity])=>[rarity,returned.filter(c=>c.collectionRarity===rarity).length]));
 if(returned.length!==100||new Set(returned.map(c=>c.serial)).size!==100||!expected.every(([,r,q])=>rarityCounts[r]===q))throw Error('MOCK_RARITY_OR_SERIAL_MISMATCH');
 let exhausted=false;
 try{await macro.requestMacro({requestId:'mock-sandbox-overdraw',count:1,selection:'normal'});}
 catch(e){exhausted=e.message==='MOCK_INVENTORY_INSUFFICIENT';}
 const summary=macro.summary();
 if(!exhausted||summary.remaining!==0||summary.reserved!==100||summary.requests!==2||summary.liveInventoryChanged!==false)throw Error('MOCK_STOCK_RECONCILIATION_FAILED');
 return {mode:'MOCK_ONLY',confirmedBatchUnits:100,mockCommonPull:10,mockNormalPull:90,uniqueDestinationSerials:100,rarityCounts,
  artworkReferencesVerified:true,artworkPairsReturned:100,artworkBytesFetched:false,replayVerified:true,overdrawRejected:true,
  historicalSourceLineageVerified:false,productionPullVerified:false,distributionEnabled:false,additionalMacroUnits:0,inventoryChanged:false,issued:false,
  ...(includeMockCards?{mockCards:returned}:{}),
  samples:expected.map(([code])=>{const c=returned.find(r=>r.characterCode===code);return {characterCode:code,collectionRarity:c.collectionRarity,macroIntakeRarity:c.rarity,serial:c.serial,frontArtwork:c.frontArtwork,backArtwork:c.backArtwork};})};
}
