import test from 'node:test';
import assert from 'node:assert/strict';
import {writebackDirectusOwner} from '../scripts/writeback-directus-transfer.mjs';
const bid='55b5c073-7cb7-4e9d-874c-64b27802bdd8';
const env={AJINE_DIRECTUS_TOKEN:'test',AJINE_DIRECTUS_OWNER_WRITE_CONFIRM:'TRANSFER_CONFIRMED_COPY',AJINE_DIRECTUS_OWNER_WRITE_BID:bid};
const check={ok:true,readOnly:true,polygonVerified:true,directusOwnerState:'ready',sellerOwner:'user_seller',buyerOwner:'user_buyer',registrationId:'25',copyNumber:'COPY-BETA-25'};
const row={id:900,registration_id:'25',album_id:'ALBUM-BETA-share_475784',album_copy_number:'COPY-BETA-25',registered_owner_id:'user_seller'};
function fixture(){let updated=false,patches=0,reads=0;
 const request=async (url,options={})=>{
  if(url.includes('/fields/'))return {ok:true,json:async()=>({data:[{field:'id',schema:{is_primary_key:true}}]})};
  if(url.includes('/items/Abum_Registration?')){reads++;return {ok:true,json:async()=>({data:[{...row,registered_owner_id:updated?'user_buyer':'user_seller'}]})};}
  if(url.endsWith('/items/Abum_Registration/900')&&options.method==='PATCH'){
   assert.deepEqual(JSON.parse(options.body),{registered_owner_id:'user_buyer'});patches++;updated=true;return {ok:true};
  }
  throw Error('unexpected request '+url);
 };
 return {request,get:()=>({patches,reads})};
}
test('disabled by default and makes no requests',async()=>{
 let calls=0;
 await assert.rejects(()=>writebackDirectusOwner(bid,{env:{},request:async()=>{calls++;}}),/DIRECTUS_OWNER_WRITE_DISABLED/);
 assert.equal(calls,0);
});
test('requires exact bid confirmation',async()=>{
 await assert.rejects(()=>writebackDirectusOwner(bid,{env:{...env,AJINE_DIRECTUS_OWNER_WRITE_BID:'other'}}),/TRANSFER_BID_CONFIRMATION_REQUIRED/);
});
test('verified transfer updates only the specific Directus copy and verifies readback',async()=>{
 const f=fixture();let preflights=0;
 const r=await writebackDirectusOwner(bid,{env,request:f.request,preflight:async()=>{preflights++;return check;}});
 assert.equal(r.updated,true);assert.equal(f.get().patches,1);assert.equal(preflights,2);
});
test('a changed Directus owner blocks write',async()=>{
 let patched=false;
 const f=fixture();
 const request=async(url,options)=>{if(options?.method==='PATCH')patched=true;
  if(url.includes('/items/Abum_Registration?'))return {ok:true,json:async()=>({data:[{...row,registered_owner_id:'user_other'}]})};
  return f.request(url,options);
 };
 await assert.rejects(()=>writebackDirectusOwner(bid,{env,request,preflight:async()=>check}),/DIRECTUS_OWNER_CHANGED_STOP/);
 assert.equal(patched,false);
});
test('already updated does not write again',async()=>{
 const r=await writebackDirectusOwner(bid,{env,request:async()=>{throw Error('NO_NETWORK')},preflight:async()=>({...check,directusOwnerState:'already_updated'})});
 assert.equal(r.alreadyUpdated,true);
});
test('unverified chain never writes',async()=>{
 const f=fixture();
 await assert.rejects(()=>writebackDirectusOwner(bid,{env,request:f.request,preflight:async()=>({...check,polygonVerified:false})}),/DIRECTUS_PREFLIGHT_INVALID/);
 assert.equal(f.get().patches,0);
});
