import {randomInt} from 'node:crypto';
import {unavailableMacroPredicate} from './macro/arenaUnavailableSerials.mjs';
import {buildSerialDilutionPlan} from './serialDilutionPlan.mjs';

// Draw only from unprinted, not previously replaced Street Pharaohs Common roots.
// No new inventory pool, no print, no lineage insertion, no assignment confirmation.
export function chooseUnusedCommonRoots(ranges,excluded,quantity,random=randomInt){
 if(!Array.isArray(ranges)||ranges.length!==2||!Array.isArray(excluded)||!Number.isSafeInteger(quantity)||quantity<1||quantity>100000)throw Error('INVALID_DILUTION_SOURCE_PLAN');
 const byRelease=new Map(ranges.map(r=>[r.release_code,r]));
 if(byRelease.size!==2)throw Error('DILUTION_COMMON_RELEASE_SET_INVALID');
 const excludedByRelease=new Map(ranges.map(r=>[r.release_code,[]]));
 const seen=new Set();
 for(const x of excluded){
  const r=byRelease.get(x.release_code);
  const n=Number(x.card_serial_id?.slice(-9));
  if(!r||typeof x.card_serial_id!=='string'||x.card_serial_id!==r.serial_prefix+'-'+String(n).padStart(9,'0')||!Number.isSafeInteger(n)||n<Number(r.first_serial.slice(-9))||n>Number(r.last_serial.slice(-9))||seen.has(x.card_serial_id))throw Error('DILUTION_COMMON_EXCLUSION_INVALID');
  seen.add(x.card_serial_id);excludedByRelease.get(x.release_code).push(n);
 }
 const intervals=[];let total=0;
 for(const r of ranges){
  const first=Number(r.first_serial.slice(-9)),last=Number(r.last_serial.slice(-9));
  const used=excludedByRelease.get(r.release_code).sort((a,b)=>a-b);
  if(r.rarity_tier!=='Common'||r.serial_prefix!=='STREET-PHARAOHS-'+r.release_code||!Number.isSafeInteger(first)||first<1||!Number.isSafeInteger(last)||last<first||r.first_serial!==r.serial_prefix+'-'+String(first).padStart(9,'0')||r.last_serial!==r.serial_prefix+'-'+String(last).padStart(9,'0'))throw Error('DILUTION_COMMON_RANGE_INVALID');
  let next=first;
  const push=(start,end)=>{if(end>=start){const n=end-start+1;intervals.push({r,start,offset:total,endOffset:total+n});total+=n;}};
  for(const n of used){push(next,n-1);next=n+1;}push(next,last);
 }
 if(total<quantity||total>40000000)throw Error('DILUTION_COMMON_CAPACITY_INSUFFICIENT');
 const draw=n=>{const x=random(n);if(!Number.isSafeInteger(x)||x<0||x>=n)throw Error('DILUTION_RANDOM_INVALID');return x;};
 // Floyd sample without replacement; randomize assignment order independently.
 const selected=new Set();
 for(let j=total-quantity;j<total;j++){const t=draw(j+1);selected.add(selected.has(t)?j:t);}
 const ranks=[...selected];for(let i=ranks.length-1;i>0;i--){const j=draw(i+1);[ranks[i],ranks[j]]=[ranks[j],ranks[i]];}
 return ranks.map(ticket=>{
  let low=0,high=intervals.length-1;
  while(low<high){const mid=Math.floor((low+high)/2);if(ticket<intervals[mid].endOffset)high=mid;else low=mid+1;}
  const {r,start,offset}=intervals[low];const sequence=start+ticket-offset;
  return {collectionCode:'STREET-PHARAOHS',releaseCode:r.release_code,characterCode:r.character_code,rarityTier:'Common',cardSerialId:r.serial_prefix+'-'+String(sequence).padStart(9,'0')};
 });
}

// Dedicated idle client, read-only transaction. The caller must not treat this plan as
// a reservation: later execution must re-select/revalidate under the same Macro lock.
export async function planSubmittedSerialDilutionInTransaction(db,{requestId,random=randomInt}={}){
 if(!Number.isSafeInteger(requestId)||requestId<1)throw Error('INVALID_DILUTION_REQUEST_ID');
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  const {rows:submitted}=await db.query(`SELECT s.collection_code,s.requested_quantity,s.blueprint
    FROM ajine_private.serial_dilution_submissions s JOIN public."AJINE_Macro_Allocation_Requests" r ON r.id=s.request_id
    WHERE s.request_id=$1 AND r.allocation_status='serial_submitted' AND r.collection_code=s.collection_code AND r.requested_inventory_qty=s.requested_quantity`,[requestId]);
  if(submitted.length!==1)throw Error('SERIAL_DILUTION_SUBMISSION_REQUIRED');
  const s=submitted[0];
  const {rows:ranges}=await db.query(`SELECT j.release_code,j.character_code,j.rarity_tier,j.serial_prefix,j.first_serial,j.last_serial,b.on_hand_units
    FROM ajine_private.collection1_inventory_journal j JOIN ajine_private.collection1_inventory_balances b USING(release_code,character_code,rarity_tier)
    WHERE j.event_type='OPENING_BALANCE' AND j.account_code='INVENTORY_ASSET' AND j.rarity_tier='Common' ORDER BY j.release_code`);
  const {rows:printed}=await db.query(`SELECT j.release_code,j.card_serial_id FROM ajine_private.collection1_inventory_journal j
    WHERE ${unavailableMacroPredicate} AND j.rarity_tier='Common'`);
  for(const r of ranges)if(Number(r.last_serial.slice(-9))-Number(r.first_serial.slice(-9))+1-printed.filter(p=>p.release_code===r.release_code).length!==Number(r.on_hand_units))throw Error('DILUTION_COMMON_BALANCE_MISMATCH');
  const {rows:replaced}=await db.query('SELECT source_release AS release_code,source_serial AS card_serial_id FROM public."Dilution_Serial_Log"');
  const unique=new Map([...printed,...replaced].map(x=>[x.card_serial_id,x]));
  const roots=chooseUnusedCommonRoots(ranges,[...unique.values()],Number(s.requested_quantity),random);
  const plan=buildSerialDilutionPlan({requestId,collectionCode:s.collection_code,quantity:Number(s.requested_quantity),blueprint:s.blueprint,sourceCards:roots});
  return {...plan,reserved:false,inventoryChanged:false};
}
export async function readSubmittedSerialDilutionPlan(db,options={}){
 await db.query('BEGIN READ ONLY');
 try{const plan=await planSubmittedSerialDilutionInTransaction(db,options);await db.query('COMMIT');return plan;}
 catch(e){await db.query('ROLLBACK');throw e;}
}

