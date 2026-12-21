import {planMicroCopySelection} from './microCopySelection.mjs';

// Matches the Cereal Sheet Edition I pattern list (webshell222 blob
// f175b963837e65d1451110413e6bc8eae104779d). Not a rarity-tier or price map.
const rules=[
 ['Early Copies',n=>n<=20],
 ['Repeating Digits',(_,s)=>/^(\d)\1+$/.test(s)],
 ['Sequential Numbers',(_,s)=>s.length>=3&&[1,-1].some(d=>[...s].slice(1).every((v,i)=>Number(v)-Number(s[i])===d))],
 ['Mirror Numbers',(_,s)=>s.length>=3&&s===[...s].reverse().join('')],
 ['Alternating Numbers',(_,s)=>s.length>=4&&s[0]!==s[1]&&[...s].every((v,i)=>v===s[i%2])],
 ['Milestone Numbers',n=>n%100===0],
 ['Quarter Century',n=>n%25===0],
 ['Double Luck',n=>n%100===77||n%100===88],
 ['Final Edition Copy',(n,_s,last)=>n===last]
];
// Edition I numbering starts at 1; the declared size determines the range.
export function supportsEditionOneRange(edition){
 return edition?.edition_number===1&&edition.first_copy_number===1&&Number.isSafeInteger(edition.edition_quantity)&&edition.edition_quantity>0&&edition.last_copy_number===edition.edition_quantity;
}
export function recognizedEditionOneCopies(edition={edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000}){
 if(!supportsEditionOneRange(edition))throw Error('MICRO_RECONCILE_UNSUPPORTED_EDITION');
 const last=edition.last_copy_number;
 const rows=[];
 for(let n=1;n<=last;n++){
  const groups=rules.filter(([,matches])=>matches(n,String(n),last)).map(([group])=>group);
  if(groups.length)rows.push({copyNumber:n,groups});
 }
 return rows;
}

// Single consistent database snapshot; never update existing issuance or journals.
// Unknown event types, conflicting copy histories, missing logs, and unexplained holds
// are blockers rather than stock that can be reused.
const issuedEvents=new Set(['arena_issued','standard_issued','legacy_beta_allocated','legacy_beta_allocated_nft_registration_verified']);
// Historical issue rows remain final. New lifecycle rows are append-only;
// a release removes occupancy but never erases the original log.
export function foldMicroCopyLog(edition,copyLog){
 if(!Array.isArray(copyLog))throw Error('MICRO_RECONCILE_UNSUPPORTED_LOG');
 const byCopy=new Map();
 for(const row of copyLog){
  if(row.album_edition!==edition.id||!Number.isSafeInteger(row.copy_number)||row.copy_number<edition.first_copy_number||row.copy_number>edition.last_copy_number)throw Error('MICRO_RECONCILE_UNSUPPORTED_LOG');
  if(!byCopy.has(row.copy_number))byCopy.set(row.copy_number,[]);
  byCopy.get(row.copy_number).push(row);
 }
 const occupied=[];
 const eventRefs=new Set();
 for(const [copyNumber,rows] of byCopy){
  let state='available',reservationRef=null;
  if(rows.length>1){
   if(rows.some(r=>!Number.isFinite(Date.parse(r.recorded_at))))throw Error('MICRO_RECONCILE_LOG_ORDER_REQUIRED');
   rows.sort((a,b)=>Date.parse(a.recorded_at)-Date.parse(b.recorded_at));
   if(rows.some((r,i)=>i&&Date.parse(r.recorded_at)===Date.parse(rows[i-1].recorded_at)))throw Error('MICRO_RECONCILE_AMBIGUOUS_LOG_ORDER');
  }
  for(const row of rows){
   if(row.event_ref){if(eventRefs.has(row.event_ref))throw Error('MICRO_RECONCILE_DUPLICATE_EVENT');eventRefs.add(row.event_ref);}
   if(issuedEvents.has(row.event_type)&&state==='available'){
    state='issued';reservationRef=null;continue;
   }
   const checkout=/^(arena-standard:[0-9a-f-]{36}):(hold|issue|release):micro$/i.exec(row.event_ref??'');
   if(checkout){
    const [,ref,action]=checkout;
    if(action==='hold'&&row.event_type==='arena_standard_held'&&state==='available'){state='held';reservationRef=ref;}
    else if(action==='issue'&&row.event_type==='arena_standard_issued'&&state==='held'&&reservationRef===ref){state='issued';reservationRef=null;}
    else if(action==='release'&&row.event_type==='arena_standard_released'&&state==='held'&&reservationRef===ref){state='available';reservationRef=null;}
    else throw Error('MICRO_RECONCILE_INVALID_CHECKOUT_TRANSITION');
    continue;
   }
   const match=/^(arena-room:[0-9a-f-]{36}:[0-9a-f-]{36}):(reserve|claim|release):micro$/i.exec(row.event_ref??'');
   if(!match)throw Error('MICRO_RECONCILE_UNSUPPORTED_LOG');
   const [,ref,action]=match;
   if(action==='reserve'&&row.event_type==='arena_room_reserved'&&state==='available'){
    state='reserved';reservationRef=ref;
   }else if(state==='reserved'&&reservationRef===ref&&action==='claim'&&row.event_type==='arena_room_claimed'){
    state='issued';reservationRef=null;
   }else if(state==='reserved'&&reservationRef===ref&&action==='release'&&row.event_type==='arena_room_released'){
    state='available';reservationRef=null;
   }else throw Error('MICRO_RECONCILE_INVALID_TRANSITION');
  }
  if(state!=='available')occupied.push({copyNumber,state});
 }
 return occupied;
}
export function reconcileMicroEdition({edition,inventory,copyLog,previewQuantity=200,selection={mode:'common_sequential'}}={}){
 if(!supportsEditionOneRange(edition))throw Error('MICRO_RECONCILE_UNSUPPORTED_EDITION');
 const rareCopies=recognizedEditionOneCopies(edition),quantity=edition.edition_quantity;
 const rareSet=new Set(rareCopies.map(r=>r.copyNumber));
 const occupiedCopies=foldMicroCopyLog(edition,copyLog);
 const plan=planMicroCopySelection({edition,inventory,occupiedCopies,quantity:previewQuantity,selection,rarityInventory:{albumEdition:edition.id,complete:true,verified:true,rareCopies:rareCopies.map(r=>({copyNumber:r.copyNumber,rarity:'recognized_pattern'}))}});
 const issued=occupiedCopies.filter(r=>r.state==='issued'),reserved=occupiedCopies.filter(r=>r.state==='reserved'),held=occupiedCopies.filter(r=>r.state==='held');
 const issuedRare=issued.filter(r=>rareSet.has(r.copyNumber)).map(r=>r.copyNumber).sort((a,b)=>a-b);
 const issuedRegular=issued.length-issuedRare.length;
 const reservedRecognized=reserved.filter(r=>rareSet.has(r.copyNumber)).length,reservedRegular=reserved.length-reservedRecognized;
 const heldRecognized=held.filter(r=>rareSet.has(r.copyNumber)).length,heldRegular=held.length-heldRecognized;
 const recognizedAvailable=rareCopies.length-issuedRare.length-reservedRecognized-heldRecognized;
 const regularAvailable=quantity-rareCopies.length-issuedRegular-reservedRegular-heldRegular;
 if(recognizedAvailable+regularAvailable!==inventory.available_copies)throw Error('MICRO_RECONCILE_AVAILABLE_MISMATCH');
 return {albumEdition:edition.id,editionQuantity:quantity,recognizedTotal:rareCopies.length,recognizedPercentage:rareCopies.length/quantity*100,regularTotal:quantity-rareCopies.length,issuedTotal:issued.length,issuedRecognized:issuedRare.length,issuedRecognizedNumbers:issuedRare,issuedRegular,reservedRecognized,reservedRegular,reservedTotal:reserved.length,heldRecognized,heldRegular,heldTotal:held.length,recognizedAvailable,regularAvailable,availableTotal:inventory.available_copies,preview:plan,previewOnly:true,inventoryChanged:false,journalChanged:false,reservationAuthorized:false};
}

export const reconciliationSql=`
 SELECT row_to_json(e) edition,
        row_to_json(i) inventory,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('album_edition',l.album_edition,'copy_number',l.copy_number,'event_type',l.event_type,'event_ref',l.event_ref,'recorded_at',l.recorded_at) ORDER BY l.copy_number,l.recorded_at)
          FROM public."Micro_Copy_Log" l WHERE l.album_edition=e.id),'[]'::jsonb) "copyLog"
 FROM public."Edition_Micro" e JOIN public."Micro_Inventory" i ON i.album_edition=e.id
 WHERE e.id=$1
`;
