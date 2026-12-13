import test from 'node:test';
import assert from 'node:assert/strict';
import {createMacroPersistentAward} from '../server/macroPersistentAward.mjs';
function fixture({enabled=true,verified=true}={}){
 const records=new Map();let draws=0;
 const tx={lockRegistration:async()=>{},readVerifiedRegistration:async registrationId=>({registrationId,albumId:'a',copyNumber:'c',verifiedRegistration:verified}),readDecision:async(id,source)=>records.get(source),distributionEnabled:async()=>enabled,readApprovedPolicy:async source=>{draws++;return {source,enabled:true,version:'fixture',winBasisPoints:source==='original_mystery'?0:10000,rarityWeights:[{rarity:'Common',weight:1}]};},insertDecision:async row=>{const result={...row,decisionId:'d'+records.size};records.set(row.source,result);return result;}};
 return {execute:createMacroPersistentAward({store:{transaction:fn=>fn(tx)}}),draws:()=>draws};
}
const request={registrationId:'r',source:'original_mystery'};
test('requires store',()=>assert.throws(()=>createMacroPersistentAward(),/AUTHORITATIVE_STORE/));
test('retry returns existing decision without redraw',async()=>{const f=fixture();assert.deepEqual(await f.execute(request),await f.execute(request));assert.equal(f.draws(),1);});
test('disabled distribution blocks new draw',async()=>{const f=fixture({enabled:false});await assert.rejects(f.execute(request),/MACRO_EDITION_NOT_ACTIVE/);assert.equal(f.draws(),0);});
test('unverified registration blocked',async()=>assert.rejects(fixture({verified:false}).execute(request),/VERIFIED_REGISTRATION/));
test('second chance requires prior loss',async()=>assert.rejects(fixture().execute({...request,source:'second_chance'}),/ORIGINAL_LOSS/));
test('second chance links original loss',async()=>{const f=fixture();const original=await f.execute(request);const extra=await f.execute({...request,source:'second_chance'});assert.equal(extra.originalDecisionId,original.decisionId);assert.equal(extra.won,true);});
