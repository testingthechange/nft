import {foldMicroCopyLog,recognizedEditionOneCopies,reconciliationSql} from './microEditionReconciliation.mjs';
import {unavailableMacroPredicate} from './macro/arenaUnavailableSerials.mjs';
import {tiers as approvedMacroTiers} from './macroEditionOne.mjs';
const normalize=v=>typeof v==='string'?v.toLowerCase().trim().replace(/[-_]+/g,' ').replace(/\s+/g,' '):'';
const allowed=new Set([...approvedMacroTiers.map(r=>normalize(r.rarity)),'ultimate rare']);
const count=v=>{const n=Number(v);if(v===null||v===undefined||!Number.isSafeInteger(n)||n<0)throw Error('RARITY_COUNT_INVALID');return n;};
const add=(m,k,n)=>m.set(k,(m.get(k)??0)+n);
const sorted=m=>Object.fromEntries([...m].sort(([a],[b])=>a.localeCompare(b)));
const tier=v=>{const t=normalize(v);if(!allowed.has(t))throw Error('RARITY_TIER_UNRECOGNIZED: '+JSON.stringify(v));return t;};
export function projectEditionRarityAudit({edition,inventory,copyLog,macroRoot,macroLedger,overlays=[],assignments=[],invalidOverlays=0}){
 if(edition.edition_number!==1||edition.edition_quantity!==20000||edition.first_copy_number!==1||edition.last_copy_number!==20000||inventory.edition_quantity!==20000||inventory.album_edition!==edition.id)throw Error('RARITY_EDITION_UNSUPPORTED');
 const occupied=foldMicroCopyLog(edition,copyLog),recognized=new Set(recognizedEditionOneCopies().map(x=>x.copyNumber));
 const states=Object.fromEntries(['issued','held','reserved'].map(state=>[state,occupied.filter(x=>x.state===state)]));
 for(const state of Object.keys(states))if(states[state].length!==count(inventory[state+'_copies']))throw Error('RARITY_MICRO_OCCUPANCY_MISMATCH');
 if(occupied.length+count(inventory.available_copies)!==20000)throw Error('RARITY_MICRO_BALANCE_MISMATCH');
 const issuedSet=new Set(states.issued.map(x=>x.copyNumber));
 const verified=new Map(),seenCopies=new Set(),duplicates=new Set(),serials=new Set();
 for(const a of assignments){
  const n=Number(/^COPY-BETA-([1-9][0-9]*)$/.exec(a.copy_number??'')?.[1]);
  if(!issuedSet.has(n))continue; // not part of the issued ledger
  if(seenCopies.has(n)||duplicates.has(n)){verified.delete(n);duplicates.add(n);continue;}
  seenCopies.add(n);
  if(a.verified!==true||!a.assignment_ref||!allowed.has(normalize(a.rarity_tier)))continue;
  if(serials.has(a.assignment_ref))throw Error('RARITY_DUPLICATE_MACRO_SERIAL');
  serials.add(a.assignment_ref);verified.set(n,tier(a.rarity_tier));
 }
 const root=new Map(),supply=new Map(),releases=new Set();
 if(macroRoot.length!==13)throw Error('RARITY_MACRO_ROOT_SET');
 for(const r of macroRoot){
  if(releases.has(r.release_code))throw Error('RARITY_MACRO_ROOT_DUPLICATE');
  releases.add(r.release_code);
  const t=tier(r.rarity_tier),capacity=count(r.capacity),available=count(r.available),unavailable=count(r.unavailable);
  if(available+unavailable!==capacity)throw Error('RARITY_MACRO_ROOT_BALANCE');
  add(root,t,available);add(supply,t,capacity);
 }
 const total=m=>[...m.values()].reduce((a,b)=>a+b,0);
 const global={available:count(macroLedger.available),reserved:count(macroLedger.reserved),issued:count(macroLedger.issued)};
 if(total(supply)!==40000000||total(root)!==global.available||global.available+global.reserved+global.issued!==40000000)throw Error('RARITY_MACRO_LEDGER_BALANCE');
 if(count(invalidOverlays)!==0)throw Error('RARITY_MACRO_OVERLAY_INVALID');
 const effective=new Map(root);
 for(const r of overlays){
  const from=tier(r.source_rarity),to=tier(r.destination_rarity),n=count(r.quantity);
  if(from!=='common'||(effective.get(from)??0)<n)throw Error('RARITY_MACRO_OVERLAY_BALANCE');
  add(effective,from,-n);add(effective,to,n);
 }
 if(total(effective)!==global.available)throw Error('RARITY_MACRO_EFFECTIVE_BALANCE');
 const issuedRecognized=states.issued.filter(x=>recognized.has(x.copyNumber)).length;
 const regularIssued=states.issued.filter(x=>!recognized.has(x.copyNumber));
 const historicTiers=new Map();for(const t of verified.values())add(historicTiers,t,1);
 const target=1960,baseMacroOnly=target-recognized.size;
 // Compare both interpretations. User has not yet approved whether Uncommon
 // is counted as a winning rarity. Unknown historic assignments remain unknown.
 function scenario(includeUncommon){
  const qualifies=t=>!!t&&t!=='common'&&(includeUncommon||t!=='uncommon');
  const macroOnlyVerified=regularIssued.filter(x=>qualifies(verified.get(x.copyNumber))).length;
  const macroOverlapVerified=states.issued.filter(x=>recognized.has(x.copyNumber)&&qualifies(verified.get(x.copyNumber))).length;
  const unresolvedRegular=regularIssued.filter(x=>!verified.has(x.copyNumber)).length;
  const remainingMin=Math.max(0,baseMacroOnly-macroOnlyVerified-unresolvedRegular);
  const remainingMax=Math.max(0,baseMacroOnly-macroOnlyVerified);
  const remainingRegular=20000-recognized.size-regularIssued.length;
  const heldRegular=states.held.filter(x=>!recognized.has(x.copyNumber)).length,reservedRegular=states.reserved.filter(x=>!recognized.has(x.copyNumber)).length;
  const qualifyingMacroAvailable=[...effective].reduce((sum,[t,n])=>sum+(qualifies(t)?n:0),0);
  return {macroOnlyVerified,macroOverlapVerified,unresolvedRegular,additionalMacroOnlyRequiredMin:remainingMin,additionalMacroOnlyRequiredMax:remainingMax,remainingRegularCopies:remainingRegular,availableRegularCopies:remainingRegular-heldRegular-reservedRegular,heldRegularCopies:heldRegular,reservedRegularCopies:reservedRegular,targetAlreadyExceeded:macroOnlyVerified>baseMacroOnly,
   effectiveGlobalQualifyingAvailable:qualifyingMacroAvailable,effectiveGlobalQualifyingPercent:global.available?100*qualifyingMacroAvailable/global.available:null,
   requiredOnRemainingRegularPercentMin:remainingRegular?100*remainingMin/remainingRegular:null,requiredOnRemainingRegularPercentMax:remainingRegular?100*remainingMax/remainingRegular:null};
 }
 return {editionId:edition.id,editionQuantity:20000,targetCombinedPercent:9.8,targetUniqueQualifyingCopies:target,
  micro:{recognized:recognized.size,recognizedPercent:100*recognized.size/20000,issued:states.issued.length,issuedRecognized,issuedRegular:regularIssued.length,held:states.held.length,reserved:states.reserved.length,available:inventory.available_copies},
  historicMacro:{verified:verified.size,unresolved:states.issued.length-verified.size,tiers:sorted(historicTiers)},
  baseAdditionalMacroOnly:baseMacroOnly,macroGlobal:{capacity:40000000,...global,rootAvailableByTier:sorted(root),effectiveAvailableByTier:sorted(effective)},
  scenarios:{rareAndAbove:scenario(false),uncommonAndAbove:scenario(true)},policyApproved:false,allocationAuthorized:false,inventoryChanged:false,journalChanged:false};
}
const rootSql=`SELECT j.release_code,j.rarity_tier,b.on_hand_units AS available,
 (right(j.last_serial,9)::bigint-right(j.first_serial,9)::bigint+1) AS capacity,
 (SELECT count(*) FROM ajine_private.collection1_inventory_journal x WHERE x.release_code=j.release_code AND ${unavailableMacroPredicate.replaceAll('j.','x.')}) AS unavailable
 FROM ajine_private.collection1_inventory_journal j
 JOIN ajine_private.collection1_inventory_balances b USING(release_code,character_code,rarity_tier)
 WHERE j.event_type='OPENING_BALANCE' AND j.account_code='INVENTORY_ASSET'`;
const mappingCte=`WITH mapped AS (
 SELECT l.*,r.allocation_status,
 (r.collection_code=l.destination_collection AND r.source_collection_code='STREET-PHARAOHS'
 AND r.macro_transfer_ref::text=l.transaction_ref::text
 AND r.confirmed_inventory_qty=r.requested_inventory_qty AND r.confirmed_inventory_qty>0
 AND l.source_collection='STREET-PHARAOHS' AND l.source_rarity='Common' AND l.macro_intake_rarity='Common'
 AND l.destination_collection<>'STREET-PHARAOHS'
 AND EXISTS (SELECT 1 FROM ajine_private.collection1_inventory_journal o
 WHERE o.event_type='OPENING_BALANCE' AND o.account_code='INVENTORY_ASSET' AND o.release_code=l.source_release
 AND o.rarity_tier=l.source_rarity AND o.character_code=l.source_character AND l.source_serial BETWEEN o.first_serial AND o.last_serial)
 AND count(*) OVER(PARTITION BY l.source_serial)=1 AND count(*) OVER(PARTITION BY l.destination_serial)=1) AS valid
 FROM public."Dilution_Serial_Log" l JOIN public."AJINE_Macro_Allocation_Requests" r ON r.id=l.request_id
 WHERE r.allocation_status='confirmed'
 )`;
export async function readEditionRarityAudit(db,editionId){
 if(!Number.isSafeInteger(editionId)||editionId<1)throw Error('RARITY_EDITION_ID');
 await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 try{
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  const m=(await db.query(reconciliationSql,[editionId])).rows;
  if(m.length!==1)throw Error('RARITY_MICRO_EDITION_REQUIRED');
  const album=(await db.query('SELECT a.album_id FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1',[editionId])).rows;
  if(album.length!==1||!/^ALBUM-BETA-share_[0-9]+$/.test(album[0].album_id??''))throw Error('RARITY_ALBUM_REQUIRED');
  const macroRoot=(await db.query(rootSql)).rows;
  const macroLedger=(await db.query(`SELECT COALESCE(sum(net_units) FILTER(WHERE account_code='INVENTORY_ASSET'),0) available,
  COALESCE(sum(net_units) FILTER(WHERE account_code='RESERVED_CARDS'),0) reserved,
  COALESCE(sum(net_units) FILTER(WHERE account_code='PRINTED_CARDS'),0) issued
  FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory'`)).rows[0];
  const overlays=(await db.query(mappingCte+`SELECT source_rarity,destination_rarity,count(*) quantity FROM mapped m WHERE valid IS TRUE
  AND NOT EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=m.source_serial AND ${unavailableMacroPredicate})
  GROUP BY source_rarity,destination_rarity`)).rows;
  const invalidOverlays=(await db.query(mappingCte+'SELECT count(*) n FROM mapped WHERE valid IS DISTINCT FROM true')).rows[0].n;
  const assignments=(await db.query(mappingCte+`SELECT p.copy_number,p.rarity_tier,p.assignment_ref,
   (p.assembly_status='verified' AND (SELECT count(*) FROM public."Mystery_Card_Preview_Registry" p2 WHERE p2.assignment_ref=p.assignment_ref)=1 AND EXISTS (SELECT 1 FROM public."Abum_Registration" ar WHERE ar.registration_id::text=p.registration_id::text AND ar.album_id=p.album_id AND ar.album_copy_number=p.copy_number AND ar.registration_status='verified')
   AND (EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=p.assignment_ref AND j.rarity_tier=p.rarity_tier AND j.event_type='PRINT_CONFIRMED' AND j.account_code='INVENTORY_ASSET')
   OR EXISTS(SELECT 1 FROM mapped m JOIN ajine_private.collection1_inventory_journal j ON j.card_serial_id=m.source_serial AND j.event_type='PRINT_CONFIRMED' AND j.account_code='INVENTORY_ASSET' WHERE m.valid IS TRUE AND m.destination_serial=p.assignment_ref AND m.destination_rarity=p.rarity_tier))) AS verified
   FROM public."Mystery_Card_Preview_Registry" p WHERE p.album_id=$1`,[album[0].album_id])).rows;
  return {albumId:album[0].album_id,...projectEditionRarityAudit({...m[0],macroRoot,macroLedger,overlays,invalidOverlays,assignments})};
 }finally{await db.query('ROLLBACK');}
}
