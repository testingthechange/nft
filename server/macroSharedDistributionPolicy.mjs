import {randomInt} from 'node:crypto';
// Both channels must call this same selector with the same authoritative eligible supply.
// No channel-specific release pools or weights. Caller must reserve atomically.
export function selectMacroRelease(rows,{channel,draw=randomInt}={}){
 if(!['normal','special'].includes(channel))throw Error('INVALID_MACRO_CHANNEL');
 if(!Array.isArray(rows))throw Error('INVALID_MACRO_SUPPLY');
 const seen=new Set();
 let total=0;
 for(const r of rows){
  if(!r.releaseId||seen.has(r.releaseId)||!Number.isSafeInteger(r.available)||r.available<0||r.distributionChannel!=null&&r.distributionChannel!=='shared')throw Error('INVALID_OR_CHANNEL_RESTRICTED_SUPPLY');
  seen.add(r.releaseId);total+=r.available;
 }
 if(!Number.isSafeInteger(total)||total<1||total>40000000)throw Error('INVALID_AVAILABLE_SUPPLY');
 let n=draw(total);
 if(!Number.isSafeInteger(n)||n<0||n>=total)throw Error('INVALID_DRAW');
 for(const r of rows){if(n<r.available)return r.releaseId;n-=r.available;}
 throw Error('DRAW_FAILED');
}
