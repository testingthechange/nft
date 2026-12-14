import test from 'node:test';
import assert from 'node:assert/strict';
import {createCollection1MacroGenerator} from '../server/macro/block1Collection1Generator.mjs';

const releases=Array.from({length:13},(_,i)=>({
 releaseCode:'RELEASE-'+String(i+1).padStart(2,'0'),
 characterCode:'CHAR-'+String(i+1).padStart(2,'0'),
 rarityTier:i<1?'Ultimate':i<2?'Mega Grail':i<3?'Ultra Grail':i<4?'Grail':i<5?'Legendary':i<6?'Ultra Rare':i<7?'Medium Rare':i<9?'Rare':i<11?'Uncommon':'Common',
 serialPrefix:'STREET-PHARAOHS-RELEASE-'+String(i+1).padStart(2,'0'),
 firstSequence:1,lastSequence:10,totalCount:10,availableCount:10
}));
const snapshot={collectionCode:'STREET-PHARAOHS',snapshotId:'snapshot-c1',verified:true,distributionEnabled:false,totalUnits:130,releases};

test('Block 1 Macro selects a Collection 1 card candidate only',async()=>{
 const generator=createCollection1MacroGenerator({readCollection1Ranges:async()=>snapshot,random:()=>0});
 const result=await generator();
 assert.equal(result.collectionCode,'STREET-PHARAOHS');
 assert.equal(result.releaseCode,'RELEASE-01');
 assert.equal(result.cardSerialId,'STREET-PHARAOHS-RELEASE-01-000000001');
 assert.equal(result.selectionOnly,true);
 assert.equal(result.printAuthorized,false);
 assert.equal(result.inventoryChanged,false);
});

test('Block 1 Macro is blind to Edition and rejects other collections',async()=>{
 const generator=createCollection1MacroGenerator({readCollection1Ranges:async()=>({...snapshot,collectionCode:'OTHER-COLLECTION'}),random:()=>0});
 await assert.rejects(generator,/MACRO_COLLECTION1_ONLY/);
});

test('Block 1 Macro refuses unverified or distribution-enabled source snapshots',async()=>{
 const unverified=createCollection1MacroGenerator({readCollection1Ranges:async()=>({...snapshot,verified:false}),random:()=>0});
 await assert.rejects(unverified,/SERIAL_RANGES_NOT_VERIFIED/);
 const active=createCollection1MacroGenerator({readCollection1Ranges:async()=>({...snapshot,distributionEnabled:true}),random:()=>0});
 await assert.rejects(active,/DISTRIBUTION_STATE_UNEXPECTED/);
});

test('Block 1 Macro rejects duplicate release codes and invalid random tickets',async()=>{
 const duplicate={...snapshot,releases:[...releases.slice(0,12),{...releases[0]}]};
 await assert.rejects(createCollection1MacroGenerator({readCollection1Ranges:async()=>duplicate,random:()=>0})(),/DUPLICATE_OR_MISSING_RELEASE_CODE/);
 await assert.rejects(createCollection1MacroGenerator({readCollection1Ranges:async()=>snapshot,random:()=>130})(),/INVALID_RANDOM_TICKET/);
});
