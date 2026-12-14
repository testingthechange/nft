import {createHmac} from 'node:crypto';
// Isolated product assembly. Fulfillment adapter must provide reserved, opaque card references.
// No live inventory writes or dispatch in this module.
export async function prepareSecondChanceProducts({orderId,count,secret,requestMacro}){
 if(typeof orderId!=='string'||!orderId.trim()||!Number.isSafeInteger(count)||count<1||count>100000||typeof secret!=='string'||secret.length<32||typeof requestMacro!=='function')throw Error('INVALID_SECOND_CHANCE_ORDER');
 const seen=new Set();
 function validate(batch,requestId,common){
  if(batch?.requestId!==requestId||!Array.isArray(batch.cards)||batch.cards.length!==count)throw Error('INVALID_MACRO_BATCH');
  return batch.cards.map(card=>{
   if(typeof card?.cardRef!=='string'||!card.cardRef.trim()||seen.has(card.cardRef)||card.reserved!==true||(common&&card.rarity!=='Common'))throw Error('INVALID_MACRO_CARD');
   seen.add(card.cardRef);return card.cardRef;
  });
 }
 const baseId=orderId+':base',bonusId=orderId+':bonus';
 const base=validate(await requestMacro({requestId:baseId,count,selection:'common'}),baseId,true);
 const reformatted=base.map((baseCardRef,i)=>({baseCardRef,secondChanceSerial:'SC-'+createHmac('sha256',secret).update(JSON.stringify(['product-v1',orderId,i])).digest('hex').toUpperCase()}));
 const bonus=validate(await requestMacro({requestId:bonusId,count,selection:'normal'}),bonusId,false);
 return {orderId,products:reformatted.map((p,i)=>({...p,bonusCardRef:bonus[i]})),productCount:count,reservedInventoryUnits:count*2,issued:false};
}
