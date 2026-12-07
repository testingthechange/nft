import test from 'node:test';
import assert from 'node:assert/strict';
import {readAlbumReleasePolicy as read} from '../server/albumReleasePolicyRead.mjs';
const share='share_475784', album_id='ALBUM-BETA-'+share;
const row={album_id,manifest_id:'manifest-1',release_type:'arena'};
const options=rows=>({token:'test',fetcher:async(url,init)=>{
 assert.equal(new URL(url).searchParams.get('filter[album_id][_eq]'),album_id);
 assert.equal(init.headers.Authorization,'Bearer test');
 assert.equal(init.method??'GET','GET');
 return {ok:true,json:async()=>({data:rows})};
}});
test('read-only policy never authorizes purchase',async()=>{
 const p=await read(share,options([row]));
 assert.equal(p.release_type,'arena');
 assert.equal(p.purchaseAuthorized,false);
 assert.equal(p.readOnly,true);
});
test('missing, duplicate, mismatched or incomplete profiles fail closed',async()=>{
 for(const rows of [[],[row,row],[{...row,album_id:'wrong'}],[{...row,release_type:undefined,manifest_id:''}],[{album_id,manifest_id:'m'}]])await assert.rejects(read(share,options(rows)));
});
test('pending remains blocked',async()=>{
 const p=await read(share,options([{...row,release_type:null}]));
 assert.equal(p.activation_blocked,true);
});
