import {registerSecondChanceIds} from './secondChanceIdRegistry.mjs';
import {generateSecondChanceIds} from './secondChanceIdGenerator.mjs';
// Explicit trusted Macro caller only. No scheduler, card selection or reservation.
export async function prepareMacroRoomSecondChanceIds({roomId,count}={},options={}){
 if(typeof roomId!=='string'||!roomId.trim()||roomId!==roomId.trim()||roomId.length>150)throw Error('INVALID_ROOM_ID');
 const request={source:'macro',requestId:'GLOBAL-MACRO-I:room:'+roomId,count};
 const expected=generateSecondChanceIds(request,{secret:options.secret});
 const register=options.register??registerSecondChanceIds;
 const result=await register(request,options);
 if(result?.registered!==true||result.issued!==true||result.requestId!==request.requestId||result.count!==count||result.inventoryChanged!==false||!Array.isArray(result.ids)||result.ids.length!==count||result.ids.some((id,i)=>id!==expected.ids[i]))throw Error('SECOND_CHANCE_ROOM_ID_RECONCILIATION_FAILED');
 return {roomId,requestId:request.requestId,count,ids:result.ids,registered:true,rewardsAssigned:false,inventoryChanged:false};
}
