import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {verifyTestFourArtworkPackage} from '../server/testFourArtworkPackage.mjs';
const side=s=>({bytes:Buffer.from(s),sha256:createHash('sha256').update(s).digest('hex')});
const identity={registrationId:'TEST-1',albumId:'TEST-ALBUM',copyNumber:'TEST-COPY'};
const fixture=()=>({identity,album:{...identity,front:side('album-front'),back:side('album-back')},mystery:{...identity,testOnly:true,serial:'TEST-ONLY-1',front:side('mystery-front'),back:side('mystery-back')}});
test('four artwork bytes verified without mint',()=>{const r=verifyTestFourArtworkPackage(fixture());assert.equal(Object.keys(r.artwork).length,4);assert.equal(r.fullNftPackageVerified,true);assert.equal(r.nftPushed,false);});
test('reject wrong copy and missing or corrupted artwork',()=>{let f=fixture();f.mystery.copyNumber='OTHER';assert.throws(()=>verifyTestFourArtworkPackage(f),/IDENTITY/);f=fixture();delete f.album.back;assert.throws(()=>verifyTestFourArtworkPackage(f),/HASH/);f=fixture();f.mystery.front.bytes=Buffer.from('changed');assert.throws(()=>verifyTestFourArtworkPackage(f),/HASH/);});
