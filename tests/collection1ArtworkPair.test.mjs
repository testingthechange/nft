import test from 'node:test';
import assert from 'node:assert/strict';
import {pairCollection1Artwork} from '../server/macro/collection1ArtworkPair.mjs';
const input={collectionCode:'STREET-PHARAOHS',characterCode:'BARE',characterName:'Bare Pharaoh',description:'Hope',frontArtwork:'fixture-front',frontSha256:'a'.repeat(64),artworkVersion:'1'};
test('generated back is paired deterministically without preview watermark',()=>{
 const a=pairCollection1Artwork(input);
 assert.equal(a.backSource,'generated');assert.match(a.backArtwork,/Bare Pharaoh/);assert.doesNotMatch(a.backArtwork,/TEST PREVIEW/);
 assert.equal(a.pairSha256,pairCollection1Artwork(input).pairSha256);assert.equal(a.published,false);
});
test('custom override takes priority and changes pair hash',()=>{
 const a=pairCollection1Artwork({...input,customBackArtwork:'fixture-back',customBackSha256:'b'.repeat(64)});
 assert.equal(a.backArtwork,'fixture-back');assert.equal(a.backSource,'custom');assert.notEqual(a.pairSha256,pairCollection1Artwork(input).pairSha256);
 assert.throws(()=>pairCollection1Artwork({...input,customBackArtwork:'fixture-back'}),/CUSTOM_BACK_ARTWORK_INCOMPLETE/);
});
