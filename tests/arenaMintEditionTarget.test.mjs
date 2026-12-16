import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyArenaMintEditionTarget} from '../server/arenaMintEditionTarget.mjs';
const share='share_995512',registrationId='51';
const microEdition={editionId:2,editionNumber:2,quantity:20000,firstCopy:20001,lastCopy:40000,backsideColor:'#E5E7EB'};
const row={share_id:share,copy_number:20500,arena_slot_number:9,micro_edition_snapshot:microEdition,manifest_id:'pub',release_type:'arena'};
const e={verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId,albumId:'ALBUM-BETA-'+share,copyNumber:'COPY-BETA-20500',microEdition,arena:{slotNumber:9,roomCapacity:500,roomCeiling:5000,manifestId:'pub',purchaseOrderId:'arena-po-'+'a'.repeat(64)}};
test('new Arena share and copy outside old fixture range are selected from verified Edition evidence',()=>assert.equal(verifyArenaMintEditionTarget(e,row,{share,registrationId}).edition.editionNumber,2));
test('legacy and mismatched Edition, manifest, target or PO remain held',()=>{
 for(const [ev,r,config] of [[{...e,arena:null},row,{share,registrationId}],[{...e,microEdition:null},row,{share,registrationId}],[{...e,arena:{...e.arena,purchaseOrderId:null}},row,{share,registrationId}],[e,{...row,manifest_id:'wrong'},{share,registrationId}],[e,{...row,release_type:'standard'},{share,registrationId}],[e,row,{share:'share_778187',registrationId}]])assert.throws(()=>verifyArenaMintEditionTarget(ev,r,config),/ARENA_MINT_EDITION_EVIDENCE_REQUIRED/);
});
