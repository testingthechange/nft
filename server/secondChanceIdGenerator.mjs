import {createHmac} from 'node:crypto';
// Macro owns count, card selection, inventory and reward linkage.
// Stable IDs for a stable request; no issuance or database writes here.
export function generateSecondChanceIds(request,{secret}={}){
 const {requestId,count}=request??{};
 if(request?.source!=='macro'||typeof requestId!=='string'||!requestId.trim()||requestId.length>200||!Number.isSafeInteger(count)||count<0||count>100000||typeof secret!=='string'||secret.length<32)throw Error('INVALID_MACRO_ID_REQUEST');
 const ids=Array.from({length:count},(_,i)=>'SC-'+createHmac('sha256',secret).update(JSON.stringify(['macro-id-v1',requestId,i])).digest('hex').toUpperCase());
 return Object.freeze({requestId,count,ids:Object.freeze(ids),inventoryChanged:false,issued:false});
}
