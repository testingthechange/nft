import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {assembleStoredMysteryArtwork} from '../server/productAssemblyArtwork.mjs';
const frontBytes=Buffer.from('front'),backBytes=Buffer.from('back');
const hash=b=>createHash('sha256').update(b).digest('hex');
const serial='STREET-PHARAOHS-R1-000000001';
const identity={registrationId:'34',albumId:'A',copyNumber:'C'};
const values={assignmentRef:serial,releaseId:'R1',characterCode:'AJINE-11',rarityTier:'Common',frontArtwork:'front',backArtwork:'back'};
const board={mode:'verified_projection',identity,groups:{macroMystery:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{value,status:'ready'}]))}};
const stored={collectionCode:'STREET-PHARAOHS',characterCode:'AJINE-11',cardSerialId:serial,frontArtwork:'front',backArtwork:'back',frontBytes,backBytes,frontSha256:hash(frontBytes),backSha256:hash(backBytes),pairSha256:'pair'};
test('reads exact serial and returns both verified sides',async()=>{
 const result=await assembleStoredMysteryArtwork(null,{board,readArtwork:async(db,args)=>{assert.deepEqual(args,{releaseCode:'R1',sequence:1});return stored;}});
 assert.equal(result.artworkReady,true);assert.equal(result.mystery.assignmentRef,serial);assert.deepEqual(result.mystery.frontBytes,frontBytes);assert.deepEqual(result.mystery.backBytes,backBytes);assert.equal(result.deliveryAuthorized,false);
});
test('rejects mismatched stored identity and bytes',async()=>{
 await assert.rejects(assembleStoredMysteryArtwork(null,{board,readArtwork:async()=>({...stored,cardSerialId:'other'})}),/IDENTITY_MISMATCH/);
 await assert.rejects(assembleStoredMysteryArtwork(null,{board,readArtwork:async()=>({...stored,frontBytes:Buffer.from('wrong')})}),/HASH_MISMATCH/);
});
