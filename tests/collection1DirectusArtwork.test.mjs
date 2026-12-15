import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readCollection1ArtworkPair} from '../server/macro/collection1DirectusArtwork.mjs';
const id='12345678-1234-1234-1234-123456789abc';
const row={character_code:'BARE',character_name:'Bare Pharaoh',description:'Hope',artwork:id,master_collection:{collection_code:'STREET-PHARAOHS'}};
const fetcher=async url=>url.includes('/items/')?Response.json({data:[row]}):new Response('fixture-image',{headers:{'content-type':'image/png'}});
test('reads and hashes front before generating matching back',async()=>{
 const a=await readCollection1ArtworkPair({characterCode:'BARE',token:'fixture',fetcher});
 assert.equal(a.frontSha256,createHash('sha256').update('fixture-image').digest('hex'));
 assert.equal(a.backSource,'generated');assert.equal(a.published,false);
});
test('custom back is hashed and wrong character rejected',async()=>{
 const a=await readCollection1ArtworkPair({characterCode:'BARE',token:'fixture',fetcher,customBackFileId:id});
 assert.equal(a.backSource,'custom');
 await assert.rejects(readCollection1ArtworkPair({characterCode:'OTHER',token:'fixture',fetcher}),/COLLECTION1_CHARACTER_NOT_EXACT/);
});
