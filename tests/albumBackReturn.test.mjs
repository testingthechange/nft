import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {buildAlbumBackReturn,deliverAlbumBackReturn} from '../server/albumBackReturn.mjs';
const back_artwork='<svg/>';
const row={status:'registered',registration_id:'10',album_id:'ALBUM-BETA-share_475784',copy_number:'COPY-BETA-10',edition:'Beta 1',rarity:'Common',rules_version:'v1',design_template:'beta-back-v1',background_color_hex:'#E5E7EB',back_artwork,artwork_sha256:createHash('sha256').update(back_artwork).digest('hex'),privateField:'not sent'};
test('projects only artwork fields',()=>{const p=buildAlbumBackReturn(row);assert.equal(p.copy_number,row.copy_number);assert.equal(p.privateField,undefined);});
test('rejects changed artwork',()=>assert.throws(()=>buildAlbumBackReturn({...row,back_artwork:'changed'}),/REGISTERED_ARTWORK_REQUIRED/));
test('requires exact acknowledged fingerprint',async()=>{const env={AJINE_ALBUM_BACK_RETURN_TOKEN:'x'.repeat(32)};await assert.rejects(deliverAlbumBackReturn(row,{env,fetcher:async()=>Response.json({ok:true,stored:true,registrationMatched:true,artwork_sha256:'wrong'})}),/UNCONFIRMED/);const result=await deliverAlbumBackReturn(row,{env,fetcher:async()=>Response.json({ok:true,stored:true,registrationMatched:true,artwork_sha256:row.artwork_sha256})});assert.equal(result.stored,true);});
