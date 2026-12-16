// One-time reconciliation of Beta Max sandbox copy history; no allocation/mint writes.
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const ALBUM='ALBUM-BETA-share_475784', SHARE='share_475784', QTY=20000, LEGACY=28;
const tables=['Micro_Journal','Micro_Ledger','Micro_Copy_Log','Micro_Inventory'];
const uuid=key=>{const h=createHash('sha256').update('ajine.micro.opening.v1:'+key).digest('hex');return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-a'+h.slice(17,20)+'-'+h.slice(20,32);};
const iso=value=>new Date(value).toISOString();
export function buildOpening({edition,source,nftRegistrations,asOf}){
 if(Number(edition.edition_number)!==1||Number(edition.edition_quantity)!==QTY||Number(edition.first_copy_number)!==1||Number(edition.last_copy_number)!==QTY||edition.album_id!==ALBUM||!Number.isSafeInteger(Number(edition.id)))throw Error('BETA_MAX_EDITION_MISMATCH');
 if(Number(source.counter)!==LEGACY||source.productionCounterCount!==0||source.arenaLedgerCount!==0||source.activeArenaSlotCount!==0||source.registrations.length!==LEGACY)throw Error('BETA_MAX_SOURCE_CHANGED_REVIEW_REQUIRED');
 const sorted=[...source.registrations].sort((a,b)=>Number(a.copy_number)-Number(b.copy_number));
 const ids=new Set();
 for(const [i,r] of sorted.entries()){
  if(Number(r.copy_number)!==i+1||r.ownership_status!=='sandbox_test_only'||Number(r.arena_slot_number)!==0||!/^\d+$/.test(String(r.id))||ids.has(String(r.id))||!Number.isFinite(Date.parse(r.registered_at)))throw Error('LEGACY_COPY_HISTORY_INVALID');
  ids.add(String(r.id));
 }
 const verified=new Set();
 for(const r of nftRegistrations){
  const match=/^COPY-BETA-([1-9][0-9]*)$/.exec(r.album_copy_number);
  const n=Number(match?.[1]);
  if(!Number.isInteger(n)||n<1||n>LEGACY||String(sorted[n-1].id)!==String(r.registration_id)||r.registration_status!=='verified'||verified.has(n))throw Error('NFT_LEGACY_REGISTRATION_MISMATCH');
  verified.add(n);
 }
 const stamp=iso(asOf), eid=Number(edition.id), prefix='beta-max-edition-1';
 const out={Micro_Journal:[],Micro_Ledger:[],Micro_Copy_Log:[],Micro_Inventory:[]};
 function journal(ref,type,qty,sourceReference){
  const row={id:uuid(ref),album_edition:eid,event_ref:ref,event_type:type,source_channel:'legacy_standard',quantity:qty,source_reference:sourceReference,recorded_at:stamp};
  if(type==='opening_supply')row.source_channel='edition';
  out.Micro_Journal.push(row);return row;
 }
 function posting(entry,account,debit,credit,balance){
  const ref=entry.event_ref+':'+account;
  out.Micro_Ledger.push({id:uuid(ref),album_edition:eid,journal_entry:entry.id,posting_ref:ref,account,debit_units:debit,credit_units:credit,balance_after:balance,recorded_at:stamp});
 }
 const opening=journal(prefix+':opening','opening_supply',QTY,'Edition_Micro:'+eid);
 posting(opening,'available',QTY,0,QTY);posting(opening,'edition_supply',0,QTY,QTY);
 for(const [i,r] of sorted.entries()){
  const n=i+1,ref=prefix+':legacy:'+n;
  const kind=verified.has(n)?'legacy_beta_allocated_nft_registration_verified':'legacy_beta_allocated';
  const entry=journal(ref,kind,1,'commercial_sandbox_registration:'+r.id);
  posting(entry,'issued',1,0,n);posting(entry,'available',0,1,QTY-n);
  out.Micro_Copy_Log.push({id:uuid(ref+':copy'),album_edition:eid,event_ref:ref,copy_number:n,event_type:kind,source_channel:'legacy_standard',recorded_at:iso(r.registered_at)});
 }
 out.Micro_Inventory.push({id:uuid(prefix+':inventory'),album_edition:eid,edition_quantity:QTY,available_copies:QTY-LEGACY,reserved_copies:0,issued_copies:LEGACY,held_copies:0,as_of:stamp});
 return {rows:out,verifiedNftRegistrations:verified.size,legacyAllocated:LEGACY,available:QTY-LEGACY,nextExpectedCopy:LEGACY+1};
}
async function sourceRead(db){
 const registrations=(await db.query('SELECT id::text,copy_number,ownership_status,arena_slot_number,registered_at FROM public.ajine_sandbox_registrations WHERE share_id=$1 ORDER BY copy_number',[SHARE])).rows;
 const counts=(await db.query(`SELECT (SELECT last_copy_number FROM public.ajine_sandbox_album_copy_counters WHERE share_id=$1) AS counter,
 (SELECT count(*)::int FROM public.ajine_album_copy_counters WHERE share_id IN ($1,$2)) AS "productionCounterCount",
 (SELECT count(*)::int FROM public.ajine_album_arena_ledger WHERE album_id IN ($1,$2)) AS "arenaLedgerCount",
 (SELECT count(*)::int FROM public.ajine_album_arena_slots WHERE album_id IN ($1,$2) AND active) AS "activeArenaSlotCount"`,[SHARE,ALBUM])).rows[0];
 return {...counts,registrations};
}
function normalize(value){return value instanceof Date?value.toISOString():value;}
function verify(rows,expected){
 if(rows.length!==expected.length)return false;
 const index=new Map(rows.map(r=>[r.id,r]));
 return expected.every(e=>{const actual=index.get(e.id);return actual&&Object.keys(e).every(k=>normalize(actual[k])===normalize(e[k]));});
}
async function run(){
 const apply=process.argv.includes('--apply');
 if(apply&&process.env.AJINE_CONFIRM_BETA_MAX_MICRO_OPENING!=='YES')throw Error('AJINE_CONFIRM_BETA_MAX_MICRO_OPENING=YES required');
 const nftUrl=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL,commercialUrl=process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL;
 if(!nftUrl||!commercialUrl)throw Error('NFT_AND_COMMERCIAL_READONLY_DATABASE_URLS_REQUIRED');
 const {default:pg}=await import('pg');
 const options=connectionString=>({connectionString,connectionTimeoutMillis:7000,statement_timeout:20000});
 const nft=new pg.Client(options(nftUrl)),commercial=new pg.Client(options(commercialUrl));
 try{
  await nft.connect();await commercial.connect();
  if((await nft.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres'||(await commercial.query('SELECT current_database() AS name')).rows[0].name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
  await commercial.query('BEGIN READ ONLY');
  await nft.query(apply?'BEGIN':'BEGIN READ ONLY');
  if(apply)await nft.query('LOCK TABLE public."Micro_Journal",public."Micro_Ledger",public."Micro_Copy_Log",public."Micro_Inventory" IN SHARE ROW EXCLUSIVE MODE');
  const editions=(await nft.query(`SELECT e.*,c.album_id FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" c ON c.id=e.album_campaign WHERE c.album_id=$1 AND e.edition_number=1`,[ALBUM])).rows;
  if(editions.length!==1)throw Error('BETA_MAX_EDITION_NOT_UNIQUE');
  const edition=editions[0],source=await sourceRead(commercial);
  const readNft=async()=>(await nft.query('SELECT registration_id,album_copy_number,registration_status FROM public."Abum_Registration" WHERE album_id=$1 ORDER BY registration_id',[ALBUM])).rows;
  const nftRegistrations=await readNft();
  const current={};
  for(const t of tables)current[t]=(await nft.query('SELECT * FROM public."'+t+'" WHERE album_edition=$1',[edition.id])).rows;
  const existingCount=Object.values(current).reduce((n,rows)=>n+rows.length,0);
  const asOf=current.Micro_Inventory[0]?.as_of??new Date();
  const plan=buildOpening({edition,source,nftRegistrations,asOf});
  if(existingCount&&!tables.every(t=>verify(current[t],plan.rows[t])))throw Error('EXISTING_MICRO_REPORTS_REQUIRE_REVIEW');
  if(apply&&!existingCount){
   for(const t of tables)for(const row of plan.rows[t]){
    const keys=Object.keys(row);
    await nft.query('INSERT INTO public."'+t+'" ('+keys.join(',')+') VALUES ('+keys.map((_,i)=>'$'+(i+1)).join(',')+')',keys.map(k=>row[k]));
   }
  }
  if(apply){
   for(const t of tables){
    const rows=(await nft.query('SELECT * FROM public."'+t+'" WHERE album_edition=$1',[edition.id])).rows;
    if(!verify(rows,plan.rows[t]))throw Error('REPORT_READBACK_FAILED:'+t);
   }
   if(JSON.stringify(await sourceRead(commercial))!==JSON.stringify(source)||JSON.stringify(await readNft())!==JSON.stringify(nftRegistrations))throw Error('SOURCE_CHANGED_DURING_RECONCILIATION');
  }
  await nft.query('COMMIT');await commercial.query('ROLLBACK');
  console.log(JSON.stringify({apply,verified:apply,alreadyPosted:!!existingCount,albumId:ALBUM,editionQuantity:QTY,legacyAllocated:plan.legacyAllocated,nftRegistrationVerified:plan.verifiedNftRegistrations,available:plan.available,nextExpectedCopy:plan.nextExpectedCopy,journalEntries:plan.rows.Micro_Journal.length,ledgerPostings:plan.rows.Micro_Ledger.length,copyLogEntries:plan.rows.Micro_Copy_Log.length,allocationChanged:false,manifestChanged:false,mysteryChanged:false},null,2));
 }catch(error){await nft.query('ROLLBACK').catch(()=>{});await commercial.query('ROLLBACK').catch(()=>{});throw error;}
 finally{await nft.end().catch(()=>{});await commercial.end().catch(()=>{});}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)await run();
