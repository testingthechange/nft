import test from 'node:test';
import assert from 'node:assert/strict';
import {planArenaInventoryMovement} from '../server/arenaInventoryLifecycle.mjs';
const id='12345678-1234-1234-1234-123456789abc';
const room={id,albumEdition:2,offerQuantity:200,distributionType:'giveaway',priceCents:0,claimDeadline:'2027-01-02T00:00:00Z',state:'draft'};
const units=Array.from({length:200},(_,i)=>({reservationId:'aaaaaaaa-aaaa-aaaa-aaaa-'+String(i+1).padStart(12,'0'),roomId:id,albumEdition:2,copyNumber:52+i,macroSerial:'COMMON-'+i,microState:'available',macroState:'available'}));
const before='2027-01-01T00:00:00Z',after='2027-01-02T00:00:00Z';
const held=units.map(u=>({...u,microState:'reserved',macroState:'reserved',winnerId:'winner-'+u.copyNumber}));
const balanced=p=>p.entries.every(e=>[e.micro,e.macro].every(j=>j.postings.reduce((n,l)=>n+l.debitUnits-l.creditUnits,0)===0));
test('200 products produce paired balanced reservation journals, stable retry references',()=>{
 const p=planArenaInventoryMovement({room,units,action:'reserve',asOf:before});
 assert.equal(p.entries.length,200);assert.ok(balanced(p));assert.equal(p.entries[0].micro.postings[0].account,'reserved');assert.equal(p.entries[0].macro.postings[0].account,'RESERVED_CARDS');assert.equal(p.reservationAuthorized,false);
 assert.deepEqual(planArenaInventoryMovement({room,units,action:'reserve',asOf:before}),p);
});
test('free acceptance and verified priced claims transfer the original paired reservation to issued',()=>{
 const u=held[0];const evidence={verified:true,roomId:id,reservationId:u.reservationId,winnerId:u.winnerId,claimRef:'accept-1',amountCents:0,kind:'free_acceptance'};
 const args={room:{...room,state:'claim_open'},units:[u],action:'claim',asOf:before,evidence};
 const p=planArenaInventoryMovement(args);assert.ok(balanced(p));assert.equal(p.entries[0].micro.postings[0].account,'issued');assert.equal(p.entries[0].macro.postings[0].account,'PRINTED_CARDS');assert.ok(p.entries[0].originalReservationRef.endsWith(':reserve'));
 const paid={...args,room:{...args.room,priceCents:3000,distributionType:'purchase_offer'},evidence:{...evidence,amountCents:3000,kind:'payment_confirmed'}};assert.ok(balanced(planArenaInventoryMovement(paid)));
 assert.throws(()=>planArenaInventoryMovement({...args,evidence:{...evidence,winnerId:'other'}}));assert.throws(()=>planArenaInventoryMovement({...args,asOf:after}));assert.throws(()=>planArenaInventoryMovement({...paid,evidence}));
});
test('expired 15 unclaimed pairs return both exact units, with separate reversing refs',()=>{
 const p=planArenaInventoryMovement({room:{...room,state:'claim_open'},units:held.slice(185),action:'release',asOf:after});
 assert.equal(p.quantity,15);assert.ok(balanced(p));assert.equal(p.entries[0].micro.postings[0].account,'available');assert.equal(p.entries[0].macro.postings[0].account,'INVENTORY_ASSET');assert.notEqual(p.entries[0].sourceReference,p.entries[0].originalReservationRef);
 assert.throws(()=>planArenaInventoryMovement({room:{...room,state:'claim_open'},units:held.slice(185),action:'release',asOf:before}));
 assert.throws(()=>planArenaInventoryMovement({room:{...room,state:'cancelled'},units:[{...held[0],microState:'issued'}],action:'release',asOf:before}));
});
test('reject duplicates, mismatched room, partial reserve and incompatible paired states',()=>{
 for(const bad of [[...units.slice(1),units[1]],units.slice(1),[{...units[0],roomId:'other'},...units.slice(1)],[{...units[0],macroState:'reserved'},...units.slice(1)]])assert.throws(()=>planArenaInventoryMovement({room,units:bad,action:'reserve',asOf:before}));
});

test('200 reserved, 10 independent Standard issues, 185 claims, 15 returns conserve supply',()=>{
 const micro={available:19949,reserved:0,issued:51};
 const macro={INVENTORY_ASSET:40000000,RESERVED_CARDS:0,PRINTED_CARDS:0};
 const apply=p=>{for(const e of p.entries){for(const l of e.micro.postings)micro[l.account]+=l.debitUnits-l.creditUnits;for(const l of e.macro.postings)macro[l.account]+=l.debitUnits-l.creditUnits;}assert.equal(Object.values(micro).reduce((a,b)=>a+b),20000);assert.equal(Object.values(macro).reduce((a,b)=>a+b),40000000);};
 apply(planArenaInventoryMovement({room,units,action:'reserve',asOf:before}));
 assert.deepEqual(micro,{available:19749,reserved:200,issued:51});
 // Independent Standard postings must draw only from available.
 micro.available-=10;micro.issued+=10;macro.INVENTORY_ASSET-=10;macro.PRINTED_CARDS+=10;
 for(const u of held.slice(0,185))apply(planArenaInventoryMovement({room:{...room,state:'claim_open'},units:[u],action:'claim',asOf:before,evidence:{verified:true,roomId:id,reservationId:u.reservationId,winnerId:u.winnerId,claimRef:'accept-'+u.copyNumber,amountCents:0,kind:'free_acceptance'}}));
 apply(planArenaInventoryMovement({room:{...room,state:'claim_open'},units:held.slice(185),action:'release',asOf:after}));
 assert.deepEqual(micro,{available:19754,reserved:0,issued:246});
 assert.deepEqual(macro,{INVENTORY_ASSET:39999805,RESERVED_CARDS:0,PRINTED_CARDS:195});
});
test('collector stock can reserve before price but not claim at zero',()=>{
 const paid={...room,distributionType:'purchase_offer',priceCents:0};
 assert.equal(planArenaInventoryMovement({room:paid,units,action:'reserve',asOf:before}).quantity,200);
 assert.throws(()=>planArenaInventoryMovement({room:{...paid,state:'claim_open'},units:[held[0]],action:'claim',asOf:before,evidence:{verified:true,roomId:id,reservationId:held[0].reservationId,winnerId:held[0].winnerId,claimRef:'test',amountCents:0,kind:'free_acceptance'}}),/PRICE_INVALID/);
});
