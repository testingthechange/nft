import test from 'node:test';
import assert from 'node:assert/strict';
import {validateGlobalRarityConfiguration as validate,readGlobalRarityConfiguration as read}
  from '../server/globalRarityConfigurationRead.mjs';

const row=(code,target,status='draft',sort=1)=>({
  tier_code:code,tier_name:code,target_probability:target,
  reference_universe:20000000,status,sort
});

test('empty configuration is not ready and does not activate distribution',()=>{
  const result=validate([]);
  assert.equal(result.referenceUniverse,20000000);
  assert.equal(result.configurationReady,false);
  assert.equal(result.approvedTargets,null);
  assert.equal(result.distributionActive,false);
});
test('draft targets never become approved distribution configuration',()=>{
  const result=validate([row('Common',null),row('Legendary',null)]);
  assert.equal(result.configurationReady,false);
  assert.equal(result.approvedTargets,null);
});
test('only complete approved targets totaling one produce ready JSON',()=>{
  const result=validate([row('Common','0.9','approved'),row('Legendary','0.1','approved')]);
  assert.equal(result.configurationReady,true);
  assert.equal(result.approvedTargets.Common,0.9);
  assert.equal(result.approvedTargets.Legendary,0.1);
  assert.equal(result.distributionActive,false);
});
test('mixed approval, wrong sums, duplicates and reference overrides stay invalid',()=>{
  assert.equal(validate([row('Common','0.9','approved'),row('Legendary',null)]).configurationReady,false);
  assert.equal(validate([row('Common','0.8','approved'),row('Legendary','0.1','approved')]).configurationReady,false);
  assert.throws(()=>validate([row('Common',null),row('Common',null)]),/DUPLICATE/);
  assert.throws(()=>validate([{...row('Common','0.9'),reference_universe:1000000}]),/REFERENCE/);
});
test('malformed probability and approved missing target rejected',()=>{
  assert.throws(()=>validate([row('Legendary','1e-6')]),/PROBABILITY/);
  assert.throws(()=>validate([row('Legendary','1.5')]),/PROBABILITY/);
  assert.throws(()=>validate([row('Legendary',null,'approved')]),/REQUIRED/);
});
test('read uses GET and returns JSON without writes',async()=>{
  const requests=[];
  const fetcher=async(url,options)=>{
    requests.push({url:String(url),options});
    return {ok:true,json:async()=>({data:[row('Common','0.9','approved'),
      row('Legendary','0.1','approved')]})};
  };
  const result=JSON.parse(await read({token:'test-token',fetcher}));
  assert.equal(result.configurationReady,true);
  assert.equal(requests.length,1);
  assert.equal(requests[0].options.method,'GET');
  assert.match(requests[0].url,/AJINE_Global_Rarity_Configuration/);
});
