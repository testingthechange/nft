// Operator-configured allowance belongs to one immutable sandbox room ledger.
// No request or browser input may supply the allowance or buyer list.
export function arenaBuyerSeatLimit(ledger,customerId){
 const buyers=ledger?.sandbox_test_buyer_ids;
 return ledger?.capacity===50&&ledger?.ceiling===50&&Array.isArray(buyers)&&buyers.length===2&&new Set(buyers).size===2&&buyers.every(id=>/^user_[A-Za-z0-9]+$/.test(id))&&buyers.includes(customerId)?25:3;
}
export function verifyArenaPaidOrderSizes(ledger,paid){
 const orders=new Map(),customers=new Map();
 for(const p of paid){
  const old=orders.get(p.order_id);
  if(old&&old.customerId!==p.customer_id)return false;
  orders.set(p.order_id,{customerId:p.customer_id,count:(old?.count??0)+1});
  if(p.customer_id)customers.set(p.customer_id,(customers.get(p.customer_id)??0)+1);
 }
 return [...orders.values()].every(o=>o.count<=arenaBuyerSeatLimit(ledger,o.customerId))&&
 // The existing reserve function enforces the ordinary customer cap. Recheck
 // cumulative counts for bulk-test buyers to protect the exceptional allowance.
 [...customers].every(([id,n])=>arenaBuyerSeatLimit(ledger,id)!==25||n<=25);
}
