import test from 'node:test';
import assert from 'node:assert/strict';
import {executeMockArenaPurchaseOrder} from '../server/mockArenaPurchaseOrder.mjs';
import {createMockMacroFulfillment} from '../server/macro/mockMacroFulfillment.mjs';

const secret='mock-arena-secret-'.repeat(3);
const stock=Array.from({length:600},(_,i)=>({serial:'private-'+i,rarity:i<200?'Common':i<202?'Ultra Rare':'Rare'}));
test('500-seat Mock Ping requests 490 original plus 10/10 Second Chance and returns 500 positions',async()=>{
 const macro=createMockMacroFulfillment({inventory:stock,secret,random:()=>0});
 const calls=[];
 const result=await executeMockArenaPurchaseOrder({secret,requestMacro:async req=>{calls.push({count:req.count,selection:req.selection});return macro.requestMacro(req);}});
 assert.deepEqual(calls,[{count:490,selection:'normal'},{count:10,selection:'common'},{count:10,selection:'normal'}]);
 assert.equal(result.roomProducts.length,500);
 assert.equal(result.workOrder.originalMacroCards,490);
 assert.equal(result.workOrder.secondChanceProducts,10);
 assert.equal(result.inventoryAccounting.totalInventoryUnits,510);
 assert.equal(result.inventoryAccounting.albumCopies,500);
 assert.equal(result.roomReentryGreen,true);
 assert.equal(result.issued,false);
 assert.equal(result.liveInventoryChanged,false);
 assert.equal(new Set(result.roomProducts.flatMap(p=>p.kind==='original'?[p.macroCardRef]:[p.baseCardRef,p.bonusCardRef])).size,510);
 assert.equal(macro.summary().reserved,510);
});
test('does not re-enter if inventory cannot fulfill all three requests',async()=>{
 const macro=createMockMacroFulfillment({inventory:stock.slice(0,509),secret,random:()=>0});
 await assert.rejects(executeMockArenaPurchaseOrder({secret,requestMacro:macro.requestMacro}),/INSUFFICIENT/);
});
