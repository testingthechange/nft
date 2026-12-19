import {prepareSecondChanceProducts} from '../secondChanceProduct.mjs';
import {selectAvailableCollection1Candidate} from './collection1AvailableSelector.mjs';
import {recordCollection1MacroPrint} from './collection1JournalWriter.mjs';
import {resolveMacroProductForRoot} from './macroReplacementProduct.mjs';

// Trusted server-side fulfillment only; no public HTTP endpoint.
// Caller must supply the locked, approved room quantity; no percentage decision here.
// Dedicated idle client required: both prints and registry commit or roll back together.
// Rollback tests use temporary negative registry IDs so the real sequence does not advance.
export async function confirmSecondChanceMacroOrder(db,options={}){
 await db.query('BEGIN');
 try{
  const result=await confirmSecondChanceMacroOrderInTransaction(db,options);
  await db.query(result.rolledBack?'ROLLBACK':'COMMIT');
  const {cardEvidence,...summary}=result;
  return summary;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
// Used by the room PO orchestrator. The outer PO owns the single transaction.
export async function confirmSecondChanceMacroOrderInTransaction(db,{roomId,count,secret,dryRun=false,env=process.env}={}){
 if(typeof roomId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(roomId)||!Number.isSafeInteger(count)||count<1||count>100000||typeof secret!=='string'||secret.length<32)throw Error('INVALID_SECOND_CHANCE_ROOM_ORDER');
 if(typeof dryRun!=='boolean'||roomId.startsWith('ROLLBACK-')!==dryRun)throw Error('SECOND_CHANCE_TEST_ROOM_MODE_MISMATCH');
 const orderId='second-chance-room:'+roomId;
 const prefix=orderId+':';
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  const readRegistry=async()=>(await db.query('SELECT second_chance_id,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity,status,assigned_at FROM public."AJINE_Second_Chance_Registry" WHERE macro_request_id=$1 FOR UPDATE',[orderId])).rows;
  const readJournal=async()=>(await db.query("SELECT source_reference,transaction_id,release_code,character_code,rarity_tier,card_serial_id FROM ajine_private.collection1_inventory_journal WHERE event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET' AND left(source_reference,length($1::text))=$1",[prefix])).rows;
  const old=await readRegistry(), oldJournal=await readJournal();
  const replay=old.length!==0||oldJournal.length!==0;
  // Disabled by default; historical committed allocations remain replayable.
  if(!dryRun&&!replay&&env.AJINE_SECOND_CHANCE_ENABLED!=='true')throw Error('SECOND_CHANCE_DISABLED');
  if(dryRun&&replay)throw Error('SECOND_CHANCE_TEST_ROOM_ALREADY_EXISTS');
  if(replay&&(old.length!==count||oldJournal.length!==count*2))throw Error('SECOND_CHANCE_ORDER_RECONCILIATION_REQUIRED');
  const prior=new Map(oldJournal.map(r=>[r.source_reference,r]));
  if(prior.size!==oldJournal.length)throw Error('SECOND_CHANCE_JOURNAL_DUPLICATE');
  const receipts=new Map();
  const prepared=await prepareSecondChanceProducts({orderId,count,secret,requestMacro:async({requestId,count:qty,selection})=>{
   const cards=[];
   for(let i=0;i<qty;i++){
    const key=requestId+':'+i;
    const p=prior.get(key);
    if(replay&&!p)throw Error('SECOND_CHANCE_JOURNAL_MISSING');
    const candidate=p?{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:p.release_code,characterCode:p.character_code,rarityTier:p.rarity_tier,cardSerialId:p.card_serial_id}:await selectAvailableCollection1Candidate({db,selection});
    if(selection==='common'&&candidate.rarityTier!=='Common')throw Error('SECOND_CHANCE_BASE_NOT_COMMON');
    const {product,artwork}=await resolveMacroProductForRoot(db,candidate);
    const receipt=await recordCollection1MacroPrint(db,{requestId:key,candidate});
    if(receipt.recorded!==true||receipt.cardSerialId!==candidate.cardSerialId||receipt.replayed!==replay||(p&&receipt.transactionId!==p.transaction_id))throw Error('SECOND_CHANCE_PRINT_UNCONFIRMED');
    receipts.set(product.cardSerialId,{candidate,product,receipt,key,artwork});
    cards.push({cardRef:product.cardSerialId,rarity:product.macroIntakeRarity,reserved:true});
   }
   return {requestId,cards};
  }});
  const expected=prepared.products.map(p=>{
   const reward=receipts.get(p.bonusCardRef);
   return {second_chance_id:p.secondChanceSerial,original_mystery_card_id:p.baseCardRef,reward_mystery_card_id:p.bonusCardRef,macro_allocation_ref:reward.receipt.transactionId,reward_rarity:reward.product.rarityTier,status:'assigned'};
  });
  if(!replay){
   for(const [index,row] of expected.entries())await db.query(`INSERT INTO public."AJINE_Second_Chance_Registry"
    (second_chance_id,macro_request_id,generated_at,status,original_mystery_card_id,reward_mystery_card_id,macro_allocation_ref,reward_rarity,assigned_at${dryRun?',id':''})
    VALUES($1,$2,now(),'assigned',$3,$4,$5,$6,now()${dryRun?',$7':''})`,[row.second_chance_id,orderId,row.original_mystery_card_id,row.reward_mystery_card_id,row.macro_allocation_ref,row.reward_rarity,...(dryRun?[-1-index]:[])]);
  }
  const current=await readRegistry(), journal=await readJournal();
  const byId=new Map(current.map(r=>[r.second_chance_id,r])), byKey=new Map(journal.map(r=>[r.source_reference,r]));
  if(byId.size!==count||current.length!==count||expected.some(e=>{const row=byId.get(e.second_chance_id);return !row?.assigned_at||Object.keys(e).some(k=>row[k]!==e[k]);})||journal.length!==2*count||byKey.size!==2*count||[...receipts.values()].some(({candidate:c,receipt:r,key})=>{const j=byKey.get(key);return !j||j.transaction_id!==r.transactionId||j.card_serial_id!==c.cardSerialId||j.rarity_tier!==c.rarityTier||j.release_code!==c.releaseCode||j.character_code!==c.characterCode;}))throw Error('SECOND_CHANCE_COMMIT_READBACK_FAILED');
  // Verify both sides of both card postings through the official report itself.
  const accounting=(await db.query(`SELECT event_type,count(*)::int AS lines,sum(debit_units)::int AS debits,sum(credit_units)::int AS credits
   FROM ajine_private.macro_official_journal WHERE accounting_scope='collection1_serial_inventory'
   AND left(source_reference,length($1::text))=$1 GROUP BY event_type`,[prefix])).rows;
  if(accounting.length!==2||!['SECOND_CHANCE_BASE_CONFIRMED','SECOND_CHANCE_BONUS_CONFIRMED'].every(event=>accounting.some(r=>r.event_type===event&&r.lines===count*2&&r.debits===count&&r.credits===count)))throw Error('SECOND_CHANCE_OFFICIAL_ACCOUNTING_NOT_VERIFIED');
  const cardEvidence=[...receipts.values()].map(({candidate,product,receipt,key,artwork})=>({
   requestId:key,transactionId:receipt.transactionId,rootSerial:candidate.cardSerialId,
   serial:product.cardSerialId,collectionCode:product.collectionCode,releaseCode:product.releaseCode,
   characterCode:product.characterCode,rarityTier:product.rarityTier,macroIntakeRarity:product.macroIntakeRarity,
   frontArtwork:artwork.frontArtwork,backArtwork:artwork.backArtwork,pairSha256:artwork.pairSha256,
   frontSha256:artwork.frontSha256,backSha256:artwork.backSha256
  }));
  return {cardEvidence,orderId,roomId,products:prepared.products,productCount:count,confirmedInventoryUnits:dryRun?0:count*2,wouldConfirmInventoryUnits:count*2,accounting,rolledBack:dryRun,inventoryChanged:!dryRun&&!replay,replayed:replay,roomDispatched:false,minted:false};
}

