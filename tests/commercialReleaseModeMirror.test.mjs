import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileCommercialReleaseModes} from '../server/commercialReleaseModeMirror.mjs';

const campaign={id:4,album_id:'ALBUM-BETA-share_736487',manifest_id:'pub_abc123',release_type:'arena',status:'draft',edition_locked:false,schedule_hold:true,release_type_locked:false};
const product={id:120,share_id:'share_736487',publishId:'pub_abc123',release_type:'pending',status_:'holding'};
function harness({nft=campaign,commercial=product,duplicated=false}={}){
 const state={nft:{...nft},commercial:{...commercial},patches:[],requests:[]};
 const fetcher=async(url,options={})=>{
  const uri=new URL(url),method=options.method||'GET';
  state.requests.push({path:uri.pathname,method});
  let response,ok=true,status=200;
  if(uri.pathname==='/items/AJINE_Album_Campaigns')response=[state.nft];
  else if(uri.pathname==='/items/player_manifests')response=duplicated?[state.commercial,state.commercial]:[state.commercial];
  else if(uri.pathname==='/items/player_manifests/120'&&method==='PATCH'){
   const update=JSON.parse(options.body);
   state.patches.push(update);
   state.commercial={...state.commercial,...update};
   response=state.commercial;
  }else {ok=false;status=404;response=null;}
  return {ok,status,json:async()=>({data:response})};
 };
 return {state,fetcher};
}
async function run(h){return reconcileCommercialReleaseModes({nftToken:'nt',commercialToken:'ct',fetcher:h.fetcher});}
test('selected Arena updates existing Commercial record, never creates one',async()=>{
 const h=harness();const out=await run(h);
 assert.equal(out.updated,1);assert.equal(out.recordsCreated,0);
 assert.deepEqual(h.state.patches,[{release_type:'arena'}]);
 assert.equal(h.state.commercial.release_type,'arena');
 const second=await run(h);
 assert.equal(second.unchanged,1);assert.equal(second.updated,0);
 assert.equal(h.state.patches.length,1);
 assert.equal(h.state.requests.some(r=>r.method==='POST'),false);
});
test('Standard and Pending choices mirror into existing row',async()=>{
 for(const mode of ['standard','pending']){
  const h=harness({nft:{...campaign,release_type:mode}});
  const result=await run(h);
  assert.equal(result.updated,mode==='pending'?0:1);
  assert.equal(h.state.commercial.release_type,mode);
 }
});
test('manifest mismatch fails closed without writes',async()=>{
 const h=harness({commercial:{...product,publishId:'pub_other'}});
 const result=await run(h);assert.equal(result.held,1);assert.equal(h.state.patches.length,0);
});
test('duplicate Commercial matches fail closed',async()=>{
 const h=harness({duplicated:true});const result=await run(h);
 assert.equal(result.held,1);assert.equal(h.state.patches.length,0);
});
test('locked and live albums do not change',async()=>{
 for(const override of [{release_type_locked:true},{schedule_hold:false},{status:'released'},{edition_locked:true}]){
  const h=harness({nft:{...campaign,...override}});const result=await run(h);
  assert.equal(result.held,1);assert.equal(h.state.patches.length,0);
 }
 const h=harness({commercial:{...product,status_:'live'}});
 const result=await run(h);assert.equal(result.held,1);assert.equal(h.state.patches.length,0);
});
test('missing authentication fails before network',async()=>{
 const h=harness();await assert.rejects(reconcileCommercialReleaseModes({nftToken:'',commercialToken:'ct',fetcher:h.fetcher}),/TOKENS_REQUIRED/);
 assert.equal(h.state.requests.length,0);
});

test('Directus Holding display value permits the same guarded Standard mirror',async()=>{
 const h=harness({nft:{...campaign,release_type:'standard'},commercial:{...product,status_:'Holding',release_type:null}});
 const result=await run(h);assert.equal(result.updated,1);assert.deepEqual(h.state.patches,[{release_type:'standard'}]);
 const live=harness({commercial:{...product,status_:'Live'}});assert.equal((await run(live)).held,1);assert.equal(live.state.patches.length,0);
});
