import test from 'node:test';
import assert from 'node:assert/strict';
import {projectEditionRarityAudit,readEditionRarityAudit} from '../server/combinedEditionRarityAudit.mjs';
import {tiers,commonCharacters} from '../server/macroEditionOne.mjs';
const edition={id:2,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000};
const inventory={album_edition:2,edition_quantity:20000,issued_copies:51,held_copies:0,reserved_copies:0,available_copies:19949};
const copyLog=Array.from({length:51},(_,i)=>({album_edition:2,copy_number:i+1,event_type:'arena_issued'}));
const slots=tiers.flatMap(t=>Array.from({length:t.characters},(_,i)=>({rarity:t.rarity,capacity:t.rarity==='Common'?commonCharacters[i].capacity:t.capacity/t.characters})));
const tierList=slots.map(s=>s.rarity),caps=slots.map(s=>s.capacity);
const macroRoot=caps.map((capacity,i)=>({release_code:'R'+i,rarity_tier:tierList[i],capacity,available:capacity-(i===12?51:0),unavailable:i===12?51:0}));
const macroLedger={available:39999949,reserved:0,issued:51};
const base={edition,inventory,copyLog,macroRoot,macroLedger};
test('target counts unique copies, not two rare events; historical unknowns produce a range',()=>{
 const a=projectEditionRarityAudit(base);
 assert.equal(a.micro.recognized,1605);assert.equal(a.micro.issuedRecognized,25);
 assert.equal(a.macroGlobal.rootAvailableByTier['ultra grail'],40);
 assert.equal(a.baseAdditionalMacroOnly,355);assert.equal(a.targetUniqueQualifyingCopies,1960);
 assert.equal(a.scenarios.rareAndAbove.additionalMacroOnlyRequiredMin,329);
 assert.equal(a.scenarios.rareAndAbove.additionalMacroOnlyRequiredMax,355);
 assert.equal(a.historicMacro.unresolved,51);
 assert.equal(a.allocationAuthorized,false);
});
test('historic macro-only and overlap counted separately; uncommon policy is explicit',()=>{
 const a=projectEditionRarityAudit({...base,assignments:[
 {copy_number:'COPY-BETA-1',rarity_tier:'Rare',assignment_ref:'R1',verified:true},
 {copy_number:'COPY-BETA-21',rarity_tier:'Rare',assignment_ref:'R2',verified:true},
 {copy_number:'COPY-BETA-23',rarity_tier:'Uncommon',assignment_ref:'R3',verified:true},
 {copy_number:'COPY-BETA-24',rarity_tier:'Common',assignment_ref:'R4',verified:true},
 {copy_number:'COPY-BETA-26',rarity_tier:'Grail',assignment_ref:'R5',verified:false}]});
 assert.equal(a.scenarios.rareAndAbove.macroOverlapVerified,1);
 assert.equal(a.scenarios.rareAndAbove.macroOnlyVerified,1);
 assert.equal(a.scenarios.uncommonAndAbove.macroOnlyVerified,2);
 assert.equal(a.scenarios.rareAndAbove.additionalMacroOnlyRequiredMax,354);
 assert.equal(a.scenarios.uncommonAndAbove.additionalMacroOnlyRequiredMax,353);
});
test('dilution shifts effective product tiers, not root capacity or supply',()=>{
 const a=projectEditionRarityAudit({...base,overlays:[{source_rarity:'Common',destination_rarity:'Legendary',quantity:100}]});
 assert.equal(a.macroGlobal.effectiveAvailableByTier.common,a.macroGlobal.rootAvailableByTier.common-100);
 assert.equal(a.macroGlobal.effectiveAvailableByTier.legendary,a.macroGlobal.rootAvailableByTier.legendary+100);
 assert.equal(a.macroGlobal.available,macroLedger.available);
 assert.throws(()=>projectEditionRarityAudit({...base,invalidOverlays:1}),/OVERLAY_INVALID/);
});
test('unbalanced journal or missing issued copy fails closed',()=>{
 assert.throws(()=>projectEditionRarityAudit({...base,macroLedger:{...macroLedger,available:macroLedger.available-1}}),/LEDGER_BALANCE/);
 assert.throws(()=>projectEditionRarityAudit({...base,copyLog:copyLog.slice(1)}),/OCCUPANCY/);
});
test('wrong database rolls back and no other SQL is executed',async()=>{
 const q=[];const db={query:async sql=>{q.push(sql);return {rows:[{name:'wrong'}]};}};
 await assert.rejects(readEditionRarityAudit(db,2),/NFT_DB_MISMATCH/);
 assert.deepEqual(q,['BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY','SELECT current_database() AS name','ROLLBACK']);
});

test('unknown future tiers are named rather than silently treated as rare',()=>{
 const rows=macroRoot.map((r,i)=>i===0?{...r,rarity_tier:'Unknown Future Tier'}:r);
 assert.throws(()=>projectEditionRarityAudit({...base,macroRoot:rows}),/RARITY_TIER_UNRECOGNIZED:.*Unknown Future Tier/);
});
