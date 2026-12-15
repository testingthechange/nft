import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pairCollection1Artwork} from '../server/macro/collection1ArtworkPair.mjs';
import {storeCollection1Artwork,readCollection1SerialArtwork} from '../server/macro/collection1ArtworkStorage.mjs';
const frontBytes=Buffer.from('fixture front');
const pair=pairCollection1Artwork({collectionCode:'STREET-PHARAOHS',characterCode:'BARE',characterName:'Bare Pharaoh',description:'Hope',frontArtwork:'fixture',frontSha256:createHash('sha256').update(frontBytes).digest('hex'),artworkVersion:'1'});
const backBytes=Buffer.from(pair.backArtwork);
const release={releaseCode:'BARE-01',characterCode:'BARE',totalCount:100};
const input={pair,frontBytes,backBytes,release,firstSequence:1,lastSequence:100};
test('stores verified artwork and binds exact range',async()=>{
 const calls=[];
 const db={query:async(sql,args)=>{calls.push({sql,args});return {rows:[{last_sequence:100,pair_sha256:pair.pairSha256}]}}};
 const result=await storeCollection1Artwork(db,input);
 assert.equal(result.inventoryChanged,false);assert.equal(calls.length,3);
 await assert.rejects(storeCollection1Artwork(db,{...input,frontBytes:Buffer.from('changed')}),/ARTWORK_BYTES_MISMATCH/);
 await assert.rejects(storeCollection1Artwork(db,{...input,lastSequence:101}),/ARTWORK_RANGE_INVALID/);
});
test('rejects conflicting existing binding',async()=>{
 const db={query:async()=>({rows:[{last_sequence:100,pair_sha256:'different'}]})};
 await assert.rejects(storeCollection1Artwork(db,input),/ARTWORK_RANGE_ALREADY_BOUND/);
});
test('retrieves original bytes by serial and rejects missing or corrupted artwork',async()=>{
 const db={query:async()=>({rows:[{pair_data:pair,pair_sha256:pair.pairSha256,front_bytes:frontBytes,back_bytes:backBytes}]})};
 const result=await readCollection1SerialArtwork(db,{releaseCode:'BARE-01',sequence:42});
 assert.equal(result.cardSerialId,'STREET-PHARAOHS-BARE-01-000000042');assert.deepEqual(result.frontBytes,frontBytes);
 await assert.rejects(readCollection1SerialArtwork({query:async()=>({rows:[]})},{releaseCode:'BARE-01',sequence:42}),/ARTWORK_SERIAL_NOT_BOUND/);
 await assert.rejects(readCollection1SerialArtwork({query:async()=>({rows:[{pair_data:pair,front_bytes:Buffer.from('bad'),back_bytes:backBytes}]})},{releaseCode:'BARE-01',sequence:42}),/ARTWORK_BYTES_MISMATCH/);
});
