import test from 'node:test';
import assert from 'node:assert/strict';
import {readPersistedProductAssembly} from '../server/productAssemblyPersistedRead.mjs';

const reg={registrationId:'r1',albumId:'album',copyNumber:'copy-3',nftConfirmed:true};
const macro={registrationId:'r1',albumId:'album',copyNumber:'copy-3',assignmentRef:'assignment',releaseId:'release',rarityTier:'Common',characterCode:'AJINE-01'};
function adapter({registrations=[reg],assignments=[macro],database='ajine_nft_postgres'}={}){
 const statements=[];
 const client={async connect(){},async end(){},async query(sql,params){statements.push({sql,params});if(sql.startsWith('SELECT current_database'))return {rows:[{name:database}]};if(sql.includes('FROM public."Abum_Registration" r'))return {rows:registrations};if(sql.includes('FROM ajine_private.macro_reservations r'))return {rows:assignments};return {rows:[]};}};
 return {clientFactory:()=>client,connectionString:'test-connection',statements};
}
test('reads matching verified NFT and confirmed Macro as assembled without delivering',async()=>{
 const a=adapter();const r=await readPersistedProductAssembly({registrationId:'r1',...a});
 assert.equal(r.status,'assembled');assert.equal(r.mystery.characterCode,'AJINE-01');
 assert.equal(r.inventoryChanged,false);assert.equal(r.deliveryAuthorized,false);
 assert.ok(a.statements.some(s=>s.sql.includes('READ ONLY')));
 assert.ok(a.statements.every(s=>!/^\\s*(INSERT|UPDATE|DELETE)\\b/i.test(s.sql)));
});
test('waits for Macro or NFT branch',async()=>{
 assert.equal((await readPersistedProductAssembly({registrationId:'r1',...adapter({assignments:[]})})).status,'waiting_for_macro');
 assert.equal((await readPersistedProductAssembly({registrationId:'r1',...adapter({registrations:[{...reg,nftConfirmed:false}]})})).status,'waiting_for_nft');
});
test('rejects mismatch, duplication or wrong database',async()=>{
 await assert.rejects(readPersistedProductAssembly({registrationId:'r1',...adapter({assignments:[{...macro,copyNumber:'wrong'}]})}),/ASSEMBLY_IDENTITY_MISMATCH/);
 await assert.rejects(readPersistedProductAssembly({registrationId:'r1',...adapter({assignments:[macro,macro]})}),/MULTIPLE_ORIGINAL_MYSTERIES/);
 await assert.rejects(readPersistedProductAssembly({registrationId:'r1',...adapter({database:'other'})}),/NFT_DATABASE_MISMATCH/);
});
