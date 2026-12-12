import test from 'node:test';
import assert from 'node:assert/strict';
import {readVerifiedOriginalArenaMicroIdentity} from '../server/arenaOriginalMicroRegistrationRead.mjs';

const identity={registrationId:'25',albumId:'ALBUM-BETA-share_475784',copyNumber:'COPY-BETA-25'};
const verified={...identity,registrationStatus:'verified',registrationRecordId:4};
const mock=(rows=[verified],database='ajine_nft_postgres')=>({
 async connect(){},async end(){},async query(sql){
   if(sql.includes('current_database()'))return {rows:[{name:database}]};
   if(sql.includes('FROM public."Abum_Registration"'))return {rows};
   return {rows:[]};
 }
});
const options=(rows,database)=>({connectionString:'test',clientFactory:()=>mock(rows,database)});
test('verified registration supplies Micro identity but not a win/loss',async()=>{
 const r=await readVerifiedOriginalArenaMicroIdentity(identity,options([verified]));
 assert.equal(r.verifiedRegistration,true);
 assert.equal(r.copyNumber,identity.copyNumber);
 assert.equal(r.won,null);
 assert.equal(r.microResultFinalized,false);
 assert.equal(r.eligibleForFinalOutcome,false);
 assert.equal(r.inventoryChanged,false);
});
test('missing or duplicate verified registrations fail closed',async()=>{
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity(identity,options([])),/ORIGINAL_MICRO_VERIFIED_REGISTRATION_REQUIRED/);
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity(identity,options([verified,verified])),/ORIGINAL_MICRO_VERIFIED_REGISTRATION_REQUIRED/);
});
test('wrong registration identity and nonverified status fail closed',async()=>{
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity(identity,options([{...verified,copyNumber:'COPY-BETA-9'}])),/ORIGINAL_MICRO_REGISTRATION_MISMATCH/);
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity(identity,options([{...verified,registrationStatus:'pending'}])),/ORIGINAL_MICRO_REGISTRATION_MISMATCH/);
});
test('wrong database and missing identity rejected',async()=>{
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity(identity,options([verified],'other')),/NFT_DATABASE_MISMATCH/);
 await assert.rejects(()=>readVerifiedOriginalArenaMicroIdentity({...identity,copyNumber:''},options([verified])),/MICRO_REGISTRATION_IDENTITY_REQUIRED/);
});
