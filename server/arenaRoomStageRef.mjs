export function arenaStageReserveEntry(order,copyNumber){
 const id='micro-v2:arena-stage:'+order.purchaseOrderId+':'+copyNumber;
 return {copyNumber,eventRef:id,eventType:'arena_reserved',sourceChannel:'arena',sourceReference:id,account:'reserved'};
}

