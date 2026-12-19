import {randomUUID} from 'node:crypto';
import {foldMicroCopyLog,recognizedEditionOneCopies} from './microEditionReconciliation.mjs';
import {planMicroCopySelection} from './microCopySelection.mjs';
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const text=v=>typeof v==='string'&&v.trim().length>0&&v.length<=256;
const minor=n=>Number.isSafeInteger(n)&&n>0;
const read=async(db,q,p=[]) => (await db.query(q,p)).rows;
const one=async(db,q,p=[])=>{const r=await read(db,q,p);if(r.length!==1)throw Error('ARENA_STANDARD_AUTHORITY_ROW_REQUIRED');return r[0];};
const accounts=['available','held','reserved','issued'];
const ref=(holdId,action)=>'arena-standard:'+holdId+':'+action+':micro';
export function planArenaStandardCopy({edition,inventory,copyLog}){
 if(edition.release_type!=='arena'||edition.status!=='published'||edition.edition_number!==1||edition.edition_quantity!==20000||edition.first_copy_number!==1||edition.last_copy_number!==20000)throw Error('ARENA_STANDARD_EDITION_NOT_SUPPORTED');
 return planMicroCopySelection({edition,inventory,occupiedCopies:foldMicroCopyLog(edition,copyLog),quantity:1,selection:{mode:'common_sequential'},rarityInventory:{albumEdition:edition.id,complete:true,verified:true,rareCopies:recognizedEditionOneCopies().map(r=>({copyNumber:r.copyNumber,rarity:'recognized_pattern'}))}}).copyNumbers[0];
}
export function planArenaStandardCheckoutEvent(hold,action,evidence={}){
 if(!hold||!uuid.test(hold.id??'')||!minor(hold.album_edition)||!minor(hold.copy_number)||!minor(hold.price_cents)||!text(hold.owner_ref))throw Error('ARENA_STANDARD_HOLD_INVALID');
 const movement={hold:['available','held','arena_standard_held'],issue:['held','issued','arena_standard_issued'],release:['held','available','arena_standard_released']}[action];
 if(!movement||hold.status!=='held')throw Error('ARENA_STANDARD_TRANSITION_INVALID');
 if(action!=='hold'){
  if(evidence.verified!==true||evidence.holdId!==hold.id||evidence.albumId!==hold.album_id||evidence.ownerRef!==hold.owner_ref||!/^cs_test_/.test(hold.stripe_session_id??'')||evidence.sessionId!==hold.stripe_session_id)throw Error('ARENA_STANDARD_SESSION_UNVERIFIED');
  if(action==='issue'&&(evidence.paymentStatus!=='paid'||evidence.sessionStatus!=='complete'||evidence.amountCents!==hold.price_cents||!/^pi_/.test(evidence.paymentIntent??'')||!/^\d+$/.test(evidence.registrationId??'')||evidence.copyNumber!==hold.copy_number||evidence.registrationVerified!==true))throw Error('ARENA_STANDARD_REGISTRATION_UNVERIFIED');
  if(action==='release'&&(evidence.paymentStatus!=='unpaid'||evidence.sessionStatus!=='expired'))throw Error('ARENA_STANDARD_EXPIRATION_UNVERIFIED');
 }
 const [from,to,eventType]=movement;
 return {from,to,eventType,eventRef:ref(hold.id,action),sourceReference:action==='issue'?'commercial_sandbox_registration:'+evidence.registrationId:'arena-standard:'+hold.id,postings:[{account:to,debit:1,credit:0},{account:from,debit:0,credit:1}]};
}
async function verifyBalances(db,b){
 const balances=await read(db,'SELECT account,sum(debit_units-credit_units)::int n FROM public."Micro_Ledger" WHERE album_edition=$1 GROUP BY account',[b.album_edition]);
 const m=new Map(balances.map(r=>[r.account,r.n]));
 if(m.get('edition_supply')!==-b.edition_quantity||accounts.some(a=>!Number.isSafeInteger(b[a+'_copies'])||b[a+'_copies']<0||(m.get(a)??0)!==b[a+'_copies'])||accounts.reduce((n,a)=>n+b[a+'_copies'],0)!==b.edition_quantity)throw Error('ARENA_STANDARD_LEDGER_CONFLICT');
}
async function lockEdition(db,identity){
 const edition=await one(db,`SELECT e.*,a.album_id,a.manifest_id,a.release_type,a.status FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1 FOR UPDATE OF e`,[identity.editionId]);
 if(edition.album_id!==identity.albumId||edition.manifest_id!==identity.manifestId||edition.release_type!=='arena'||edition.status!=='published')throw Error('ARENA_STANDARD_MODE_MISMATCH');
 const b=await one(db,'SELECT * FROM public."Micro_Inventory" WHERE album_edition=$1 FOR UPDATE',[edition.id]);
 await verifyBalances(db,b);
 const copyLog=await read(db,'SELECT album_edition,copy_number,event_type,event_ref,recorded_at::text recorded_at FROM public."Micro_Copy_Log" WHERE album_edition=$1',[edition.id]);
 const occupied=foldMicroCopyLog(edition,copyLog);
 if(accounts.filter(a=>a!=='available').some(a=>occupied.filter(r=>r.state===a).length!==b[a+'_copies']))throw Error('ARENA_STANDARD_LOG_CONFLICT');
 return {edition,b,copyLog};
}
async function post(db,b,hold,action,evidence,stamp){
 const e=planArenaStandardCheckoutEvent(hold,action,evidence);
 if(b[e.from+'_copies']<1)throw Error('ARENA_STANDARD_STOCK_UNAVAILABLE');
 b[e.from+'_copies']--;b[e.to+'_copies']++;
 const j=randomUUID();
 await db.query('INSERT INTO public."Micro_Journal"(id,album_edition,event_ref,event_type,source_channel,quantity,source_reference,recorded_at) VALUES($1,$2,$3,$4,$5,1,$6,$7)',[j,b.album_edition,e.eventRef,e.eventType,'arena_standard',e.sourceReference,stamp]);
 for(const p of e.postings)await db.query('INSERT INTO public."Micro_Ledger"(id,album_edition,journal_entry,posting_ref,account,debit_units,credit_units,balance_after,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),b.album_edition,j,e.eventRef+':'+p.account,p.account,p.debit,p.credit,b[p.account+'_copies'],stamp]);
 await db.query('INSERT INTO public."Micro_Copy_Log"(id,album_edition,event_ref,copy_number,event_type,source_channel,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),b.album_edition,e.eventRef,hold.copy_number,e.eventType,'arena_standard',stamp]);
 const saved=await one(db,'UPDATE public."Micro_Inventory" SET available_copies=$2,held_copies=$3,issued_copies=$4,as_of=$5 WHERE id=$1 RETURNING *',[b.id,b.available_copies,b.held_copies,b.issued_copies,stamp]);
 if(accounts.some(a=>saved[a+'_copies']!==b[a+'_copies']))throw Error('ARENA_STANDARD_BALANCE_READBACK');
 await verifyBalances(db,saved);
}
const holdMatches=(h,i)=>h.album_edition===i.editionId&&h.album_id===i.albumId&&h.manifest_id===i.manifestId&&h.owner_ref===i.ownerRef&&h.price_cents===i.priceCents;
// These methods are internal transaction bodies. No public route, flag or
// committing wrapper is enabled yet; callers must use an idle, locked NFT DB.
async function reserve(db,i,stamp){
 if(!uuid.test(i.holdId??'')||!text(i.ownerRef)||!minor(i.priceCents)||!minor(i.editionId))throw Error('ARENA_STANDARD_HOLD_REQUEST_INVALID');
 const {edition,b,copyLog}=await lockEdition(db,i);
 const prior=await read(db,'SELECT * FROM ajine_private.arena_standard_checkout_holds WHERE id=$1 FOR UPDATE',[i.holdId]);
 if(prior.length){if(prior.length!==1||!holdMatches(prior[0],i)||prior[0].status!=='held')throw Error('ARENA_STANDARD_HOLD_REPLAY_CONFLICT');return prior[0];}
 const n=planArenaStandardCopy({edition,inventory:b,copyLog});
 const latest=copyLog.filter(r=>r.copy_number===n).reduce((m,r)=>Math.max(m,Date.parse(r.recorded_at)||0),0);
 stamp=new Date(Math.max(stamp.getTime(),latest+1));
 const h=await one(db,`INSERT INTO ajine_private.arena_standard_checkout_holds(id,album_edition,album_id,manifest_id,copy_number,owner_ref,price_cents,status,created_at) VALUES($1,$2,$3,$4,$5,$6,$7,'held',$8) RETURNING *`,[i.holdId,i.editionId,i.albumId,i.manifestId,n,i.ownerRef,i.priceCents,stamp]);
 await post(db,b,h,'hold',{},stamp);return h;
}
async function bind(db,i,sessionId){
 await lockEdition(db,i);
 if(!/^cs_test_[A-Za-z0-9_]+$/.test(sessionId))throw Error('ARENA_STANDARD_SESSION_INVALID');
 const h=await one(db,'SELECT * FROM ajine_private.arena_standard_checkout_holds WHERE id=$1 FOR UPDATE',[i.holdId]);
 if(!holdMatches(h,i)||h.status!=='held'||(h.stripe_session_id&&h.stripe_session_id!==sessionId))throw Error('ARENA_STANDARD_SESSION_CONFLICT');
 if(h.stripe_session_id===sessionId)return h;
 return one(db,'UPDATE ajine_private.arena_standard_checkout_holds SET stripe_session_id=$2 WHERE id=$1 RETURNING *',[i.holdId,sessionId]);
}
async function settle(db,i,action,evidence,stamp){
 const {b}=await lockEdition(db,i);
 const h=await one(db,'SELECT * FROM ajine_private.arena_standard_checkout_holds WHERE id=$1 FOR UPDATE',[i.holdId]);
 if(!holdMatches(h,i))throw Error('ARENA_STANDARD_HOLD_MISMATCH');
 const target=action==='issue'?'issued':'released';
 if(h.status===target){
  if(action==='issue'&&h.registration_id!==evidence.registrationId)throw Error('ARENA_STANDARD_REPLAY_CONFLICT');
  // Verify the same immutable identity and evidence before accepting a replay.
  planArenaStandardCheckoutEvent({...h,status:'held'},action,evidence);return h;
 }
 const t=new Date(Math.max(stamp.getTime(),new Date(h.created_at).getTime()+1));
 await post(db,b,h,action,evidence,t);
 return one(db,'UPDATE ajine_private.arena_standard_checkout_holds SET status=$2,registration_id=$3,terminal_at=$4 WHERE id=$1 RETURNING *',[i.holdId,target,action==='issue'?evidence.registrationId:null,t]);
}
// Actual database exercise, intentionally rolls back every journal and DDL row.
// Fake Stripe/registration references are allowed ONLY inside this test.
export async function dryRunArenaStandardAuthority(db,{editionId=2,migrationSql}={}){
 if(!minor(editionId)||typeof migrationSql!=='string'||!migrationSql.includes('arena_standard_checkout_holds'))throw Error('ARENA_STANDARD_DRY_RUN_INVALID');
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout = '5s'");
  await db.query(migrationSql);
  const source=await one(db,'SELECT a.album_id,a.manifest_id FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1',[editionId]);
  const identity={editionId,albumId:source.album_id,manifestId:source.manifest_id,ownerRef:'ROLLBACK-OWNER',priceCents:2500};
  const initial=(await lockEdition(db,identity)).b;
  const i1={...identity,holdId:randomUUID()},i2={...identity,holdId:randomUUID()},now=Date.now();
  const h1=await reserve(db,i1,new Date(now)),h2=await reserve(db,i2,new Date(now+1));
  if(h1.copy_number===h2.copy_number)throw Error('ARENA_STANDARD_DUPLICATE_COPY');
  const session1='cs_test_rollback_'+i1.holdId.replaceAll('-',''),session2='cs_test_rollback_'+i2.holdId.replaceAll('-','');
  await bind(db,i1,session1);await bind(db,i2,session2);
  const evidence=(i,session)=>({verified:true,holdId:i.holdId,albumId:i.albumId,ownerRef:i.ownerRef,sessionId:session});
  await settle(db,i1,'issue',{...evidence(i1,session1),sessionStatus:'complete',paymentStatus:'paid',amountCents:2500,paymentIntent:'pi_rollback',registrationId:String(now),registrationVerified:true,copyNumber:h1.copy_number},new Date(now+2));
  await settle(db,i2,'release',{...evidence(i2,session2),sessionStatus:'expired',paymentStatus:'unpaid'},new Date(now+3));
  const final=(await lockEdition(db,identity)).b;
  if(final.available_copies!==initial.available_copies-1||final.issued_copies!==initial.issued_copies+1||final.held_copies!==initial.held_copies||final.reserved_copies!==initial.reserved_copies)throw Error('ARENA_STANDARD_FINAL_BALANCE');
  const proof=await one(db,`SELECT count(*)::int n FROM public."Micro_Journal" WHERE event_ref IN ($1,$2,$3,$4)`,[ref(i1.holdId,'hold'),ref(i2.holdId,'hold'),ref(i1.holdId,'issue'),ref(i2.holdId,'release')]);
  if(proof.n!==4)throw Error('ARENA_STANDARD_JOURNAL_READBACK');
  await db.query('ROLLBACK');
  return {editionId,held:2,issued:1,released:1,copyNumbers:[h1.copy_number,h2.copy_number],balanced:true,rolledBack:true,inventoryChanged:false,checkoutOpened:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}

// Transactional service entry point. Only the private gateway can supply
// independently retrieved Stripe/registration evidence. Never call from a browser.
export async function runArenaStandardAuthority(db,{action,identity,sessionId,evidence}){
 if(!['reserve','read','bind','issue','release'].includes(action)||!identity||!uuid.test(identity.holdId??'')||!minor(identity.editionId)||!minor(identity.priceCents)||!text(identity.ownerRef)||!text(identity.albumId)||!text(identity.manifestId))throw Error('ARENA_STANDARD_REQUEST_INVALID');
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout = '5s'");
  let h;
  if(action==='reserve')h=await reserve(db,identity,new Date());
  else if(action==='bind')h=await bind(db,identity,sessionId);
  else if(action==='read'){
   await lockEdition(db,identity);
   h=await one(db,'SELECT * FROM ajine_private.arena_standard_checkout_holds WHERE id=$1 FOR UPDATE',[identity.holdId]);
   if(!holdMatches(h,identity))throw Error('ARENA_STANDARD_HOLD_MISMATCH');
  }else h=await settle(db,identity,action,evidence,new Date());
  await db.query('COMMIT');
  return {holdId:h.id,editionId:h.album_edition,copyNumber:h.copy_number,status:h.status,sessionId:h.stripe_session_id,registrationId:h.registration_id};
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
}
