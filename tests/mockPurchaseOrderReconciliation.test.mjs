import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileMockPurchaseOrder} from '../server/mockPurchaseOrderReconciliation.mjs';
const roomProducts=[
 ...Array.from({length:490},(_,i)=>({kind:'original',macroCardRef:'O'+i})),
 ...Array.from({length:10},(_,i)=>({kind:'second_chance',baseCardRef:'C'+i,bonusCardRef:'B'+i}))
];
const inventoryCards=[
 ...Array.from({length:490},(_,i)=>({cardRef:'O'+i,rarity:i<5?'Ultra Rare':'Common'})),
 ...Array.from({length:10},(_,i)=>({cardRef:'C'+i,rarity:'Common'})),
 ...Array.from({length:10},(_,i)=>({cardRef:'B'+i,rarity:'Rare'}))
];
test('reconciles 510 inventory units into 500 room positions by actual rarity',()=>{
 const r=reconcileMockPurchaseOrder({orderId:'MOCK-500',roomProducts,inventoryCards});
 assert.equal(r.roomPositions,500);assert.equal(r.originalCards,490);assert.equal(r.secondChanceProducts,10);
 assert.equal(r.inventoryUnitsReserved,510);assert.equal(r.inventoryUnitsConfirmed,0);
 assert.equal(r.reservationByRarity.Common,495);assert.equal(r.reservationByRarity['Ultra Rare'],5);assert.equal(r.reservationByRarity.Rare,10);
 assert.equal(r.ledgerDebitPosted,false);
});
test('rejects duplicate serial references and missing inventory identities',()=>{
 assert.throws(()=>reconcileMockPurchaseOrder({orderId:'MOCK-500',roomProducts,inventoryCards:[...inventoryCards.slice(0,-1),inventoryCards[0]]}));
 assert.throws(()=>reconcileMockPurchaseOrder({orderId:'MOCK-500',roomProducts:roomProducts.slice(1),inventoryCards}));
});
