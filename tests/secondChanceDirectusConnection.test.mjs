import test from 'node:test';
import assert from 'node:assert/strict';
import { connectSecondChanceDirectusBoard } from '../server/secondChanceDirectusConnection.mjs';

const valid = { enabled: false, distribution_percentage:'0.00',
  inventory_source:'global_macro_universe', maximum_extra_cards_per_album:1,
  total_distributed:0 };

function mock(data, status=200) {
  let call;
  const fetchImpl = async (url, options) => {
    call={url,options};
    return {ok:status===200,status,json:async()=>({data})};
  };
  return {fetchImpl, getCall:()=>call};
}
test('read-only Directus JSON feeds board without allocation', async () => {
  const m=mock([valid]);
  const result=await connectSecondChanceDirectusBoard({token:'test-token',fetchImpl:m.fetchImpl});
  assert.equal(result.configuration.enabled,false);
  assert.equal(result.configuration.distributionPercentage,0);
  assert.equal(result.status,'frame_ready');
  assert.equal(result.executionEnabled,false);
  assert.equal(result.inventoryChanged,false);
  assert.equal(m.getCall().options.method,'GET');
  assert.match(m.getCall().url,/AJINE_Second_Chance_Generator/);
  assert.equal(m.getCall().options.body,undefined);
});
test('supports Directus singleton response',async()=>{
  const m=mock(valid);
  assert.equal((await connectSecondChanceDirectusBoard({token:'test',fetchImpl:m.fetchImpl})).assigned,false);
});
test('rejects missing, ambiguous, or invalid records',async()=>{
  for (const data of [[],[valid,valid],[{...valid,distribution_percentage:null}],[{...valid,inventory_source:'other'}]]) {
    const m=mock(data);
    await assert.rejects(()=>connectSecondChanceDirectusBoard({token:'test',fetchImpl:m.fetchImpl}));
  }
  const m=mock(valid,403);
  await assert.rejects(()=>connectSecondChanceDirectusBoard({token:'test',fetchImpl:m.fetchImpl}),/READ_FAILED_403/);
});
