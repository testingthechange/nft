import test from 'node:test';
import assert from 'node:assert/strict';
import {requireMicroEdition,microAlbumBackRule,postMicroStandard} from '../server/microEditionV2.mjs';
const evidence={albumId:'ALBUM-BETA-share_475784',copyNumber:'COPY-BETA-29',registrationId:'51',microEdition:{editionId:1,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'}};
test('new copy carries the bound edition and artwork quantity',()=>{
 const s=requireMicroEdition(evidence);assert.equal(s.copyNumber,29);
 assert.equal(microAlbumBackRule(evidence,s).edition_quantity,20000);
});
test('legacy and other album metadata remain unchanged',()=>{
 assert.equal(requireMicroEdition({...evidence,copyNumber:'COPY-BETA-28'}),null);
 assert.equal(requireMicroEdition({...evidence,albumId:'other'}),null);
});
test('missing and out-of-range edition evidence fail closed',()=>{
 assert.throws(()=>requireMicroEdition({...evidence,microEdition:null}),/EVIDENCE_REQUIRED/);
 assert.throws(()=>requireMicroEdition({...evidence,copyNumber:'COPY-BETA-20001'}),/EVIDENCE_REQUIRED/);
});
test('unverified registration cannot write accounting',async()=>assert.rejects(postMicroStandard(evidence),/UNVERIFIED/));
