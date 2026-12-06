import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {storeAlbumBack} from '../server/albumBackRegistry.mjs';
const svg='<svg/>';
const record={registration_id:'10',album_id:'album',copy_number:'COPY-BETA-10',artwork_sha256:createHash('sha256').update(svg).digest('hex')};
const input={verifiedRegistration:{verified:true,record:{registration_id:'10',album_id:'album',album_copy_number:'COPY-BETA-10'}},preview:{record,svg,previewOnly:true,stored:false,minted:false}};
test('stores once and reuses original',async()=>{
 let row, writes=0;
 const fetcher=async(url,opts)=>{if(opts.method==='POST'){writes++;row=JSON.parse(opts.body);return Response.json({data:row});}return Response.json({data:row?[row]:[]});};
 const options={token:'test',fetcher};
 assert.equal((await storeAlbumBack(input,options)).created,true);
 assert.equal((await storeAlbumBack(input,options)).created,false);
 assert.equal(writes,1);
});
test('rejects mismatched identity before network',async()=>{
 await assert.rejects(storeAlbumBack({...input,verifiedRegistration:{verified:true,record:{...input.verifiedRegistration.record,registration_id:'11'}}},{token:'test',fetcher:()=>{throw Error('unexpected network');}}),/IDENTITY_MISMATCH/);
});
test('rejects tampered artwork',async()=>{
 await assert.rejects(storeAlbumBack({...input,preview:{...input.preview,svg:'changed'}},{token:'test'}),/HASH_MISMATCH/);
});
