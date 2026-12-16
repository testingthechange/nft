import test from 'node:test';
import assert from 'node:assert/strict';
import {requireMicroEdition,microAlbumBackRule,postMicroStandard} from '../server/microEditionV2.mjs';
const evidence={albumId:'ALBUM-BETA-share_475784',copyNumber:'COPY-BETA-29',registrationId:'51',microEdition:{editionId:1,editionNumber:1,quantity:20000,firstCopy:1,lastCopy:20000,backsideColor:'#E5E7EB'}};
test('new copy carries the bound edition and artwork quantity',()=>{
 const s=requireMicroEdition(evidence);assert.equal(s.copyNumber,29);
 assert.equal(microAlbumBackRule(evidence,s).edition_quantity,20000);
});
test('legacy and other album metadata remain unchanged',()=>{
 assert.equal(requireMicroEdition({...evidence,copyNumber:'COPY-BETA-28',microEdition:null}),null);
 assert.equal(requireMicroEdition({...evidence,albumId:'other',microEdition:null}),null);
});
test('missing and out-of-range edition evidence fail closed',()=>{
 assert.throws(()=>requireMicroEdition({...evidence,microEdition:null}),/EVIDENCE_REQUIRED/);
 assert.throws(()=>requireMicroEdition({...evidence,copyNumber:'COPY-BETA-20001'}),/EVIDENCE_REQUIRED/);
});
test('unverified registration cannot write accounting',async()=>assert.rejects(postMicroStandard(evidence),/UNVERIFIED/));

test('verified copy 29 posts double-entry exactly once; next copy cannot skip',async()=>{
 const e={...evidence,verified:true,source:'commercial-postgres-readback',registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true};
 let inventory={id:1,edition_quantity:20000,issued_copies:28,available_copies:19972,reserved_copies:0,held_copies:0}, journal=[],ledger=[],copy=[];
 const connect=async()=>({end:async()=>{},query:async(sql,a=[])=>{
  if(['BEGIN','COMMIT','ROLLBACK'].includes(sql))return {rows:[]};
  if(sql.includes('current_database'))return {rows:[{name:'ajine_nft_postgres'}]};
  if(sql.includes('FROM public."Edition_Micro"'))return {rows:[{album_id:e.albumId,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,backside_color:'#E5E7EB'}]};
  if(sql.includes('FROM public."Micro_Inventory"'))return {rows:[{...inventory}]};
  if(sql.startsWith('SELECT event_ref'))return {rows:copy.filter(x=>x.copy_number===a[1])};
  if(sql.startsWith('SELECT id,quantity'))return {rows:journal.filter(x=>x.event_ref===a[1])};
  if(sql.startsWith('SELECT account'))return {rows:ledger.filter(x=>x.journal_entry===a[1])};
  if(sql.startsWith('INSERT INTO public."Micro_Journal"')){journal.push({id:a[0],event_ref:a[2],event_type:a[3],quantity:1,source_reference:a[5]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Ledger"')){ledger.push({journal_entry:a[2],account:a[4],debit_units:a[5],credit_units:a[6]});return {rows:[]};}
  if(sql.startsWith('INSERT INTO public."Micro_Copy_Log"')){copy.push({event_ref:a[2],copy_number:a[3],event_type:a[4]});return {rows:[]};}
  if(sql.startsWith('UPDATE public."Micro_Inventory"')){inventory.issued_copies++;inventory.available_copies--;return {rows:[{...inventory}]};}
  throw Error('unexpected query: '+sql);
 }});
 await postMicroStandard(e,{connect});
 await postMicroStandard(e,{connect});
 assert.deepEqual([inventory.issued_copies,inventory.available_copies,journal.length,ledger.length,copy.length],[29,19971,1,2,1]);
 assert.equal(ledger.reduce((n,p)=>n+p.debit_units-p.credit_units,0),0);
 await assert.rejects(postMicroStandard({...e,registrationId:'53',copyNumber:'COPY-BETA-31'},{connect}),/SEQUENCE_WAIT/);
});

test('separate album and later edition use its own range',()=>{
 const e={...evidence,albumId:'ALBUM-BETA-share_999',copyNumber:'COPY-BETA-1001',microEdition:{editionId:2,editionNumber:2,quantity:500,firstCopy:1001,lastCopy:1500,backsideColor:'#AABBCC'}};
 const s=requireMicroEdition(e);
 assert.equal(s.copyNumber,1001);
 assert.equal(microAlbumBackRule(e,s).edition,'Edition II');
 assert.equal(microAlbumBackRule(e,s).start_copy,1001);
 assert.throws(()=>requireMicroEdition({...e,copyNumber:'COPY-BETA-1000'}),/EVIDENCE_REQUIRED/);
});
