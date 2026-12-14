import test from 'node:test';
import assert from 'node:assert/strict';
import {createMockMacroFulfillment} from '../server/macro/mockMacroFulfillment.mjs';
import {prepareSecondChanceProducts} from '../server/secondChanceProduct.mjs';
const secret='mock-secret-'.repeat(4);
const inventory=Array.from({length:30},(_,i)=>({serial:'private-'+i,rarity:i<10?'Rare':'Common'}));
test('Second Chance uses two sequential Macro reservations, 20 units for 10 products',async()=>{
 const macro=createMockMacroFulfillment({inventory,secret,random:()=>0});
 const calls=[];
 const args={orderId:'test',count:10,secret,requestMacro:async r=>{calls.push(r.selection);return macro.requestMacro(r)}};
 const result=await prepareSecondChanceProducts(args);
 assert.deepEqual(calls,['common','normal']);
 assert.equal(result.productCount,10);
 assert.equal(result.reservedInventoryUnits,20);
 assert.equal(new Set(result.products.flatMap(p=>[p.baseCardRef,p.bonusCardRef])).size,20);
 assert.equal(JSON.stringify(result).includes('private-'),false);
 assert.deepEqual(macro.summary(),{remaining:10,reserved:20,requests:2,mock:true,liveInventoryChanged:false});
 assert.deepEqual(await prepareSecondChanceProducts(args),result);
 assert.equal(macro.summary().reserved,20);
});
test('Common request cannot draw Rare or partially reserve insufficient stock',async()=>{
 const macro=createMockMacroFulfillment({inventory,secret,random:()=>0});
 await assert.rejects(macro.requestMacro({requestId:'bad',count:21,selection:'common'}),/INSUFFICIENT/);
 assert.equal(macro.summary().reserved,0);
 const result=await macro.requestMacro({requestId:'ok',count:10,selection:'common'});
 assert.ok(result.cards.every(c=>c.rarity==='Common'));
 await assert.rejects(macro.requestMacro({requestId:'ok',count:10,selection:'normal'}),/CONFLICT/);
});
