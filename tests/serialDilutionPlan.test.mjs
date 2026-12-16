import test from 'node:test';
import assert from 'node:assert/strict';
import {buildSerialDilutionPlan} from '../server/serialDilutionPlan.mjs';
const blueprint=[1,4,10,25,60].map((quantity,i)=>({releaseCode:'NEW-'+i,characterCode:'CHAR-'+i,rarityTier:['Legendary','Ultra Rare','Medium Rare','Rare','Uncommon'][i],quantity,frontArtwork:'file-'+i}));
const sourceCards=Array.from({length:100},(_,i)=>({collectionCode:'STREET-PHARAOHS',releaseCode:'ROOT-COMMON',characterCode:'ROOT',rarityTier:'Common',cardSerialId:'STREET-PHARAOHS-ROOT-COMMON-'+String(i+1).padStart(9,'0')}));
const input={requestId:1,collectionCode:'COLLECTION-3',quantity:100,blueprint,sourceCards};
test('100 unique roots are paired with 100 new real-format serials in the configured hierarchy',()=>{
 const r=buildSerialDilutionPlan(input);
 assert.equal(r.macroSupplyDelta,0);assert.equal(r.execute,false);
 assert.equal(new Set(r.pairs.map(p=>p.sourceSerial)).size,100);
 assert.equal(new Set(r.pairs.map(p=>p.destinationSerial)).size,100);
 assert.equal(r.pairs.filter(p=>p.destinationRarity==='Uncommon').length,60);
 assert.ok(r.pairs.every(p=>p.macroIntakeRarity==='Common'&&p.destinationSerial.startsWith('COLLECTION-3-')));
});
test('reject missing/duplicate serials and any non-Common source',()=>{
 assert.throws(()=>buildSerialDilutionPlan({...input,sourceCards:sourceCards.slice(1)}),/INVALID_SERIAL_DILUTION_PLAN/);
 assert.throws(()=>buildSerialDilutionPlan({...input,sourceCards:[sourceCards[0],...sourceCards.slice(0,99)]}),/REUSED_DILUTION/);
 assert.throws(()=>buildSerialDilutionPlan({...input,sourceCards:[{...sourceCards[0],rarityTier:'Rare'},...sourceCards.slice(1)]}),/REUSED_DILUTION/);
});
test('reject invalid hierarchy and missing artwork',()=>{
 assert.throws(()=>buildSerialDilutionPlan({...input,blueprint:blueprint.slice(1)}),/QUANTITY_MISMATCH/);
 assert.throws(()=>buildSerialDilutionPlan({...input,blueprint:[{...blueprint[0],frontArtwork:null},...blueprint.slice(1)]}),/INVALID_DILUTION_BLUEPRINT/);
});

import {chooseUnusedCommonRoots} from '../server/readSubmittedSerialDilutionPlan.mjs';
test('source planner excludes printed and converted roots while drawing without replacement',()=>{
 const ranges=['A','B'].map(code=>({release_code:code,character_code:code,rarity_tier:'Common',serial_prefix:'STREET-PHARAOHS-'+code,first_serial:'STREET-PHARAOHS-'+code+'-000000001',last_serial:'STREET-PHARAOHS-'+code+'-000000003'}));
 const excluded=[{release_code:'A',card_serial_id:'STREET-PHARAOHS-A-000000002'},{release_code:'B',card_serial_id:'STREET-PHARAOHS-B-000000001'}];
 const got=chooseUnusedCommonRoots(ranges,excluded,4,()=>0);
 assert.equal(new Set(got.map(r=>r.cardSerialId)).size,4);
 assert.ok(got.every(r=>!excluded.some(x=>x.card_serial_id===r.cardSerialId)));
 assert.throws(()=>chooseUnusedCommonRoots(ranges,excluded,5,()=>0),/INSUFFICIENT/);
});
