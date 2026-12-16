import test from 'node:test';
import assert from 'node:assert/strict';
import {chooseUnusedCommonRoots} from '../server/readSubmittedSerialDilutionPlan.mjs';
import {buildSerialDilutionPlan} from '../server/serialDilutionPlan.mjs';

test('mock submit button: 100 Common roots exchanged and balanced',()=>{
 const ranges=['A','B'].map(release_code=>({release_code,character_code:release_code,rarity_tier:'Common',serial_prefix:'STREET-PHARAOHS-'+release_code,first_serial:'STREET-PHARAOHS-'+release_code+'-000000001',last_serial:'STREET-PHARAOHS-'+release_code+'-000000100'}));
 const blueprint=[{releaseCode:'R1',characterCode:'C1',rarityTier:'Rare',quantity:10,frontArtwork:'mock-front-1'},{releaseCode:'R2',characterCode:'C2',rarityTier:'Common',quantity:90,frontArtwork:'mock-front-2'}];
 const draft={requestId:1,collectionCode:'MOCK-COLLECTION',quantity:100,blueprint};
 // Simulated submission, not a Directus HTTP or database integration test.
 assert.equal(blueprint.reduce((n,r)=>n+r.quantity,0),draft.quantity);
 const roots=chooseUnusedCommonRoots(ranges,[],draft.quantity,()=>0);
 const plan=buildSerialDilutionPlan({...draft,sourceCards:roots});
 assert.equal(plan.pairs.length,100);
 assert.equal(new Set(plan.pairs.map(p=>p.sourceSerial)).size,100);
 assert.equal(new Set(plan.pairs.map(p=>p.destinationSerial)).size,100);
 // In-memory accounting projection, matching the official SQL debit/credit convention.
 const journal=plan.pairs.flatMap(p=>[{collection:p.sourceCollectionCode,debit:0,credit:1},{collection:p.destinationCollectionCode,debit:1,credit:0}]);
 const ledger=new Map();
 for(const row of journal)ledger.set(row.collection,(ledger.get(row.collection)||0)+row.debit-row.credit);
 assert.equal(journal.length,200);
 assert.equal(ledger.get('STREET-PHARAOHS'),-100);
 assert.equal(ledger.get('MOCK-COLLECTION'),100);
 assert.equal([...ledger.values()].reduce((a,b)=>a+b,0),0);
 assert.equal(plan.macroSupplyDelta,0);
});
