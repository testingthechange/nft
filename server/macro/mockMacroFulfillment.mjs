import {randomInt,createHmac} from 'node:crypto';
// Test-only inventory adapter. No database, live reservation or printing.
export function createMockMacroFulfillment({inventory,secret,random=randomInt}={}){
 if(!Array.isArray(inventory)||typeof secret!=='string'||secret.length<32)throw Error('INVALID_MOCK_INVENTORY');
 const stock=new Map(),orders=new Map();
 for(const card of inventory){
  if(typeof card?.serial!=='string'||!card.serial||typeof card.rarity!=='string'||!card.rarity||stock.has(card.serial))throw Error('INVALID_MOCK_CARD');
  stock.set(card.serial,{...card});
 }
 async function requestMacro({requestId,count,selection}={}){
  if(typeof requestId!=='string'||!requestId||!Number.isSafeInteger(count)||count<1||!['common','normal'].includes(selection))throw Error('INVALID_MOCK_REQUEST');
  if(orders.has(requestId)){
   const prior=orders.get(requestId);
   if(prior.count!==count||prior.selection!==selection)throw Error('MOCK_REQUEST_CONFLICT');
   return prior.result;
  }
  const pool=[...stock.values()].filter(c=>selection==='normal'||c.rarity==='Common');
  if(pool.length<count)throw Error('MOCK_INVENTORY_INSUFFICIENT');
  const chosen=[];
  for(let i=0;i<count;i++){
   const ticket=random(pool.length);
   if(!Number.isSafeInteger(ticket)||ticket<0||ticket>=pool.length)throw Error('INVALID_MOCK_RANDOM');
   chosen.push(pool.splice(ticket,1)[0]);
  }
  const cards=chosen.map(c=>Object.freeze({cardRef:'MOCK-'+createHmac('sha256',secret).update(c.serial).digest('hex'),rarity:c.rarity,reserved:true}));
  const result=Object.freeze({requestId,cards:Object.freeze(cards),mock:true});
  for(const c of chosen)stock.delete(c.serial);
  orders.set(requestId,{count,selection,result});
  return result;
 }
 return {requestMacro,summary:()=>({remaining:stock.size,reserved:inventory.length-stock.size,requests:orders.size,mock:true,liveInventoryChanged:false})};
}
