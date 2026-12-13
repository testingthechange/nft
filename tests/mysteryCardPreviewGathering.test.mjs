import test from 'node:test';
import assert from 'node:assert/strict';
import {gatherMysteryCardPreview} from '../server/mysteryCardPreviewGathering.mjs';
import {generateMysteryCardBack} from '../server/mysteryCardBackGenerator.mjs';
const c={characterCode:'AJINE-01',characterName:'Character 1',description:'I am rare',status:'draft',artworkFileId:null};
const verifiedRegistration={verified:true,record:{registration_id:'32',album_id:'ALBUM-BETA-share_778187',album_copy_number:'COPY-BETA-3'}};
const readLibrary=async()=>({ok:true,characters:[c]});
test('front and back land on exact preview board without assignment',async()=>{
 const b=await gatherMysteryCardPreview({verifiedRegistration},{readLibrary});
 const p=b.groups.albumRarity.mysteryCardPreview;
 assert.equal(p.front.text,'I am rare');assert.match(p.back.svg,/I am rare/);assert.equal(p.copyNumber,'COPY-BETA-3');assert.equal(p.finalized,false);assert.equal(p.persisted,false);assert.equal(b.groups.albumRarity.assignmentId.value,null);
 assert.equal(p.back.artworkSha256,generateMysteryCardBack(c).artworkSha256);
});
test('reject unverified registration and non-test character',async()=>{
 await assert.rejects(gatherMysteryCardPreview({},{readLibrary}),/VERIFIED_REGISTRATION_REQUIRED/);
 await assert.rejects(gatherMysteryCardPreview({verifiedRegistration},{readLibrary:async()=>({ok:true,characters:[{...c,status:'published'}]})}),/DRAFT_HELLO_REQUIRED/);
});
test('escape artwork text',()=>assert.match(generateMysteryCardBack({...c,description:'<Hello>'}).svg,/&lt;Hello&gt;/));
