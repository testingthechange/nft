import test from 'node:test';
import assert from 'node:assert/strict';
import {setupMacroCollectionViews,verifyCollectionSetup} from '../scripts/setup-macro-collection-views.mjs';
const root={collection_code:'STREET-PHARAOHS',bookmark_id:1},future={collection_code:'FUTURE',bookmark_id:2};
const reports=apply=>[
 {apply,verified:true,views:[root,future],releaseViews:[root,future],serialQuantitiesVisible:apply,readableLayouts:apply,collectionItemPages:apply,charactersChanged:false,inventoryChanged:false,relationshipsChanged:false},
 {apply,views:[future],partitionedBy:'destination_collection',inventoryChanged:false,journalChanged:false,serialsChanged:false,permissionsChanged:false}
];
test('setup runs both guarded installers with explicit confirmation and verifies the three destination bookmarks',()=>{
 const responses=reports(true),calls=[];
 const result=setupMacroCollectionViews({args:['--apply'],env:{AJINE_CONFIRM_MACRO_COLLECTION_SETUP:'YES'},spawn:(_,args,opts)=>{calls.push([args,opts.env]);return {status:0,stdout:JSON.stringify(responses.shift())}}});
 assert.equal(result.setupComplete,true);assert.equal(result.collections.find(c=>c.collectionCode==='FUTURE').dilutionSerialLogBookmark,2);
 assert.equal(calls[0][1].AJINE_CONFIRM_MASTER_CHARACTER_VIEWS,'YES');assert.equal(calls[1][1].AJINE_CONFIRM_DILUTION_SERIAL_LOG_VIEWS,'YES');
 assert.ok(calls.every(([args])=>args.includes('--apply')));
});
test('missing confirmation, failed child or missing destination bookmark cannot report complete',()=>{
 assert.throws(()=>setupMacroCollectionViews({args:['--apply'],env:{},spawn:()=>assert.fail()}),/CONFIRMATION_REQUIRED/);
 assert.throws(()=>setupMacroCollectionViews({spawn:()=>({status:1})}),/CHILD_FAILED/);
 const [m,d]=reports(true);d.views=[];assert.throws(()=>verifyCollectionSetup(m,d,true),/PARTITION_MISMATCH/);
 d.views=[{...future,bookmark_id:null}];assert.throws(()=>verifyCollectionSetup(m,d,true),/READBACK_FAILED/);
 assert.equal(verifyCollectionSetup(...reports(false),false).setupComplete,false);
});
