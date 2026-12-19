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
 ['Final Edition Copy',n=>n===20000]
];
export function recognizedEditionOneCopies(){
 const rows=[];
 for(let n=1;n<=20000;n++){
  const groups=rules.filter(([,matches])=>matches(n,String(n))).map(([group])=>group);
  if(groups.length)rows.push({copyNumber:n,groups});
 }
 return rows;
}

// Single consistent database snapshot; never update existing issuance or journals.
// Unknown event types, duplicate copy numbers, missing logs, and unexplained holds
// are blockers rather than stock that can be reused.
const issuedEvents=new Set(['arena_issued','standard_issued','legacy_beta_allocated','legacy_beta_allocated_nft_registration_verified']);
export function reconcileMicroEdition({edition,inventory,copyLog,previewQuantity=200,selection={mode:'common_sequential'}}={}){
 if(!edition||edition.edition_number!==1||edition.edition_quantity!==20000||edition.first_copy_number!==1||edition.last_copy_number!==20000)throw Error('MICRO_RECONCILE_UNSUPPORTED_EDITION');
 if(!Array.isArray(copyLog)||copyLog.some(r=>r.album_edition!==edition.id||!issuedEvents.has(r.event_type)))throw Error('MICRO_RECONCILE_UNSUPPORTED_LOG');
 const rareCopies=recognizedEditionOneCopies();
 const rareSet=new Set(rareCopies.map(r=>r.copyNumber));
 const occupiedCopies=copyLog.map(r=>({copyNumber:r.copy_number,state:'issued'}));
 // The planner verifies complete unique occupied stock and balance. This is a
 // preview of the recognized patterns only, not an allocation authorization.
 const plan=planMicroCopySelection({edition,inventory,occupiedCopies,quantity:previewQuantity,selection,rarityInventory:{albumEdition:edition.id,complete:true,verified:true,rareCopies:rareCopies.map(r=>({copyNumber:r.copyNumber,rarity:'recognized_pattern'}))}});
 const issuedRare=occupiedCopies.filter(r=>rareSet.has(r.copyNumber)).map(r=>r.copyNumber).sort((a,b)=>a-b);
 const issuedRegular=occupiedCopies.length-issuedRare.length;
 const recognizedAvailable=rareCopies.length-issuedRare.length;
 const regularAvailable=20000-rareCopies.length-issuedRegular;
 if(recognizedAvailable+regularAvailable!==inventory.available_copies)throw Error('MICRO_RECONCILE_AVAILABLE_MISMATCH');
 return {albumEdition:edition.id,editionQuantity:20000,recognizedTotal:rareCopies.length,recognizedPercentage:rareCopies.length/20000*100,regularTotal:20000-rareCopies.length,issuedTotal:occupiedCopies.length,issuedRecognized:issuedRare.length,issuedRecognizedNumbers:issuedRare,issuedRegular,recognizedAvailable,regularAvailable,availableTotal:inventory.available_copies,preview:plan,previewOnly:true,inventoryChanged:false,journalChanged:false,reservationAuthorized:false};
}

export const reconciliationSql=`
 SELECT row_to_json(e) edition,
        row_to_json(i) inventory,
        COALESCE((SELECT jsonb_agg(jsonb_build_object('album_edition',l.album_edition,'copy_number',l.copy_number,'event_type',l.event_type) ORDER BY l.copy_number)
          FROM public."Micro_Copy_Log" l WHERE l.album_edition=e.id),'[]'::jsonb) "copyLog"
 FROM public."Edition_Micro" e JOIN public."Micro_Inventory" i ON i.album_edition=e.id
 WHERE e.id=$1
`;
