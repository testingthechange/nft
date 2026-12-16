import {randomInt} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';
import {planSealedArenaPurchaseOrder} from './readSealedArenaPurchaseOrder.mjs';
import {arenaMicroAlbumBackRule} from './microEditionV2.mjs';
import {verifyCard} from './stageArenaMacroPurchaseOrder.mjs';

// The immutable upstream Macro receipt is the only inventory input.
// No drawing, printing, or customer assignment occurs here.
export function verifyArenaMacroStage(order,receipt){
 const plan=planSealedArenaPurchaseOrder(order);
 if(receipt?.schema!=='arena.macro-po-receipt.v1'||receipt.purchaseOrderId!==order.purchaseOrderId||receipt.albumId!==order.albumId||receipt.manifestId!==order.manifestId||
  Object.keys(plan).some(k=>receipt[k]!==plan[k])||receipt.roomDispatched!==false||receipt.microAllocated!==false||receipt.distributionAuthorized!==false||receipt.minted!==false||
  receipt.directusJournalAndLedgerVerified!==true||!isDeepStrictEqual(receipt.journal,{lines:plan.macroQuantity*2,debits:plan.macroQuantity,credits:plan.macroQuantity})||
  !Array.isArray(receipt.originals)||receipt.originals.length!==plan.originalCount||!Array.isArray(receipt.secondChance)||receipt.secondChance.length!==plan.secondChanceCount)throw Error('ARENA_ROOM_MACRO_RECEIPT_INVALID');
 const orig='arena-macro-po:'+order.purchaseOrderId+':original:',sc='second-chance-room:'+order.purchaseOrderId+':';
 const cards=[...receipt.originals,...receipt.secondChance.flatMap(p=>[p.base,p.bonus])];
 cards.forEach(verifyCard);
 for(const field of ['serial','rootSerial','requestId','transactionId'])if(new Set(cards.map(c=>c[field])).size!==plan.macroQuantity)throw Error('ARENA_ROOM_MACRO_CARD_REUSE');
 if(receipt.originals.some((c,i)=>c.requestId!==orig+i)||receipt.secondChance.some((p,i)=>!/^SC-[A-F0-9]{64}$/.test(p.secondChanceSerial??'')||p.base.macroIntakeRarity!=='Common'||p.base.requestId!==sc+'base:'+i||p.bonus.requestId!==sc+'bonus:'+i)||
  new Set(receipt.secondChance.map(p=>p.secondChanceSerial)).size!==plan.secondChanceCount)throw Error('ARENA_ROOM_MACRO_PAIR_INVALID');
 return {plan,cards,prefixes:[orig,sc]};
}

function microFor(order,copyNumber,rules){
 const edition=order.microEdition;
 const rule=arenaMicroAlbumBackRule({arena:true,albumId:order.albumId},{...edition,copyNumber},rules);
 return {copyNumber,editionId:edition.editionId,editionNumber:edition.editionNumber,editionQuantity:edition.quantity,rarity:rule.rarity,backsideColor:edition.backsideColor,backRuleVersion:rule.rules_version};
}
function inputProducts(receipt){
 return [...receipt.originals.map(primaryCard=>({kind:'original',primaryCard,secondChance:null})),
  ...receipt.secondChance.map(p=>({kind:'second_chance',primaryCard:p.base,secondChance:{secondChanceSerial:p.secondChanceSerial,bonusCard:p.bonus}}))];
}
// Randomly pair the album serial with the pre-existing Macro product once.
// Customer seat randomization remains a distinct downstream commercial step.
export function buildArenaRoomProducts(order,receipt,rules,{random=randomInt,priorProducts}={}){
 const {plan}=verifyArenaMacroStage(order,receipt);
 const expected=inputProducts(receipt);
 let chosen;
 if(priorProducts){
  if(!Array.isArray(priorProducts)||priorProducts.length!==plan.roomQuantity)throw Error('ARENA_ROOM_PRODUCT_REPLAY_CONFLICT');
  const bySerial=new Map(expected.map(p=>[p.primaryCard.serial,p]));
  chosen=priorProducts.map(p=>{
   const match=bySerial.get(p?.primaryCard?.serial);
   if(!match)throw Error('ARENA_ROOM_PRODUCT_REPLAY_CONFLICT');
   bySerial.delete(p.primaryCard.serial);return match;
  });
 }else{
  chosen=expected.slice();
  for(let i=chosen.length-1;i>0;i--){const j=random(i+1);if(!Number.isSafeInteger(j)||j<0||j>i)throw Error('ARENA_ROOM_RANDOM_INVALID');[chosen[i],chosen[j]]=[chosen[j],chosen[i]];}
 }
 const products=chosen.map((p,i)=>({micro:microFor(order,order.reservedCopyRange.first+i,rules),...p}));
 if(priorProducts&&!isDeepStrictEqual(priorProducts,products))throw Error('ARENA_ROOM_PRODUCT_REPLAY_CONFLICT');
 return products;
}
