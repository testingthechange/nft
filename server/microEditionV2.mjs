import {randomUUID} from 'node:crypto';
import {readReservedArenaIssued} from './reservedArenaIssuedEvidence.mjs';
import {foldMicroCopyLog,recognizedEditionOneCopies} from './microEditionReconciliation.mjs';
const holdIdPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const exactArena=s=>Object.hasOwn(s??{},'arenaStandardHoldId');
const reservedArena=s=>Object.hasOwn(s??{},'arenaReservedClaimId');
const verified=e=>e?.verified===true&&e.source==='commercial-postgres-readback'&&e.registrationVerified===true&&e.paymentRecordMatched===true&&e.ownershipVerified===true;
const ALBUM='ALBUM-BETA-share_475784';
// Do not reinterpret legacy NFTs or use the global mystery edition.
export function requireMicroEdition(e){
 const snapshot=e?.microEdition;
 if(!snapshot&&e?.albumId!==ALBUM)return null;
 const n=Number(/^COPY-BETA-([1-9][0-9]*)$/.exec(e.copyNumber||'')?.[1]);
 if(!Number.isSafeInteger(n))throw Error('MICRO_COPY_INVALID');
 if(!snapshot&&e.albumId===ALBUM&&n<=28)return null;
 const s=snapshot;
 if(!s||!/^ALBUM-BETA-share_[0-9]+$/.test(e.albumId)||!['editionId','editionNumber','quantity','firstCopy','lastCopy'].every(k=>Number.isSafeInteger(s[k])&&s[k]>0)||s.lastCopy-s.firstCopy+1!==s.quantity||n<s.firstCopy||n>s.lastCopy||!/^#[0-9a-f]{6}$/i.test(s.backsideColor)||!/^\d+$/.test(e.registrationId||''))throw Error('MICRO_EDITION_EVIDENCE_REQUIRED');
 return Object.freeze({...s,copyNumber:n});
}
export function publicMicroEdition(s){
 return s?Object.freeze({number:s.editionNumber,quantity:s.quantity,copyNumber:s.copyNumber-s.firstCopy+1,backsideColor:s.backsideColor}):null;
}
export function microEditionLabel(n){return n===1?'Edition I':n===2?'Edition II':n===3?'Edition III':'Edition '+n;}
export function microAlbumBackRule(e,s){
 return {album_id:e.albumId,enabled:true,rules_version:'micro-edition-v2:'+s.editionId,edition:microEditionLabel(s.editionNumber),rarity:reservedArena(s)?s.reservedRarity:exactArena(s)&&s.editionNumber===1&&s.quantity===20000&&s.firstCopy===1&&s.lastCopy===20000&&recognizedEditionOneCopies().some(r=>r.copyNumber===s.copyNumber)?'Rare':'Common',background_color_name:'Edition color',background_color_hex:s.backsideColor,text_color_hex:'#222222',start_copy:s.firstCopy,end_copy:s.lastCopy,edition_quantity:s.quantity,design_template:'beta-back-v1'};
}
// Arena keeps its configured rarity; Edition declares only range, color and quantity.
export function arenaMicroAlbumBackRule(e,s,rules){
 if(!e.arena||!Array.isArray(rules)||rules.length>=100)throw Error('ARENA_ALBUM_RARITY_RULE_REQUIRED');
 const applicable=rules.filter(r=>r.enabled===true&&r.album_id===e.albumId&&!r.campaign_id&&Number.isSafeInteger(r.start_copy)&&Number.isSafeInteger(r.end_copy)&&s.copyNumber>=r.start_copy&&s.copyNumber<=r.end_copy);
 if(applicable.length!==1||typeof applicable[0].rarity!=='string'||!applicable[0].rarity.trim())throw Error('ARENA_ALBUM_RARITY_RULE_REQUIRED');
 return {...microAlbumBackRule(e,s),rarity:applicable[0].rarity};
}
const ref=e=>'micro-v2:commercial-registration:'+e.registrationId;
async function open(env){
 if(!env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('MICRO_LEDGER_DATABASE_REQUIRED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:10000});
 await db.connect();return db;
}
async function verifyEdition(db,e,s){
 const {rows}=await db.query(`SELECT e.*,a.album_id,a.manifest_id,a.release_type FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1`,[s.editionId]);
 const r=rows[0];
 if(rows.length!==1||r.album_id!==e.albumId||r.edition_number!==s.editionNumber||r.edition_quantity!==s.quantity||r.first_copy_number!==s.firstCopy||r.last_copy_number!==s.lastCopy||r.backside_color!==s.backsideColor)throw Error('MICRO_EDITION_CONFIGURATION_MISMATCH');
 return r;
}
// Exact Arena Standard holds have already been issued by the shared inventory
// authority. Artwork and mint must verify both events, never issue a second copy.
async function existingArenaStandard(db,e,s,edition){
 const holdId=s.arenaStandardHoldId;
 if(!verified(e)||e.arena||!holdIdPattern.test(holdId??'')||edition.release_type!=='arena'||
  s.editionNumber!==1||s.quantity!==20000||s.firstCopy!==1||s.lastCopy!==20000)throw Error('ARENA_STANDARD_EDITION_EVIDENCE_INVALID');
 const {rows}=await db.query('SELECT * FROM ajine_private.arena_standard_checkout_holds WHERE id=$1',[holdId]);
 const h=rows[0];
 if(rows.length!==1||h.album_edition!==s.editionId||h.album_id!==e.albumId||h.manifest_id!==edition.manifest_id||
  h.owner_ref!==e.registeredOwnerId||h.price_cents!==e.pricePaidCents||h.copy_number!==s.copyNumber||
  h.status!=='issued'||h.registration_id!==String(e.registrationId)||!/^cs_test_/.test(h.stripe_session_id??''))throw Error('ARENA_STANDARD_ISSUANCE_REQUIRED');
 const events=(await db.query('SELECT album_edition,copy_number,event_type,event_ref,recorded_at::text recorded_at,source_channel FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number=$2',[s.editionId,s.copyNumber])).rows;
 const occupied=foldMicroCopyLog({id:s.editionId,first_copy_number:s.firstCopy,last_copy_number:s.lastCopy},events);
 if(occupied.length!==1||occupied[0].state!=='issued')throw Error('ARENA_STANDARD_COPY_LOG_CONFLICT');
 for(const [action,kind,from,to,source] of [
  ['hold','arena_standard_held','available','held','arena-standard:'+holdId],
  ['issue','arena_standard_issued','held','issued','commercial_sandbox_registration:'+e.registrationId]
 ]){
  const eventRef='arena-standard:'+holdId+':'+action+':micro';
  const matching=events.filter(x=>x.event_ref===eventRef&&x.event_type===kind&&x.source_channel==='arena_standard');
  if(matching.length!==1)throw Error('ARENA_STANDARD_COPY_LOG_CONFLICT');
  const j=(await db.query('SELECT id,quantity,event_type,source_reference,source_channel FROM public."Micro_Journal" WHERE album_edition=$1 AND event_ref=$2',[s.editionId,eventRef])).rows;
  if(j.length!==1||j[0].quantity!==1||j[0].event_type!==kind||j[0].source_reference!==source||j[0].source_channel!=='arena_standard')throw Error('ARENA_STANDARD_JOURNAL_CONFLICT');
  const p=(await db.query('SELECT account,debit_units,credit_units FROM public."Micro_Ledger" WHERE album_edition=$1 AND journal_entry=$2',[s.editionId,j[0].id])).rows;
  if(p.length!==2||!p.some(x=>x.account===to&&x.debit_units===1&&x.credit_units===0)||!p.some(x=>x.account===from&&x.debit_units===0&&x.credit_units===1))throw Error('ARENA_STANDARD_LEDGER_CONFLICT');
 }
 return true;
}
async function existing(db,e,s){
 const kind=e.arena?'arena_issued':'standard_issued';
 const {rows}=await db.query('SELECT event_ref,copy_number,event_type FROM public."Micro_Copy_Log" WHERE album_edition=$1 AND copy_number=$2',[s.editionId,s.copyNumber]);
 if(!rows.length)return false;
 if(rows.length!==1||rows[0].event_ref!==ref(e)||rows[0].event_type!==kind)throw Error('MICRO_COPY_LOG_CONFLICT');
 const j=await db.query('SELECT id,quantity,event_type,source_reference FROM public."Micro_Journal" WHERE album_edition=$1 AND event_ref=$2',[s.editionId,ref(e)]);
 if(j.rows.length!==1||j.rows[0].quantity!==1||j.rows[0].event_type!==kind||j.rows[0].source_reference!=='commercial_sandbox_registration:'+e.registrationId)throw Error('MICRO_JOURNAL_CONFLICT');
 const p=await db.query('SELECT account,debit_units,credit_units FROM public."Micro_Ledger" WHERE album_edition=$1 AND journal_entry=$2',[s.editionId,j.rows[0].id]);
 if(p.rows.length!==2||!p.rows.some(x=>x.account==='issued'&&x.debit_units===1&&x.credit_units===0)||!p.rows.some(x=>x.account==='available'&&x.debit_units===0&&x.credit_units===1))throw Error('MICRO_LEDGER_CONFLICT');
 return true;
}
export async function postMicroStandard(e,{env=process.env,connect=()=>open(env)}={}){
 const s=requireMicroEdition(e);if(!s)return null;
 if(e.arena)throw Error('MICRO_ARENA_ROOM_POST_REQUIRED');
 if(!verified(e))throw Error('MICRO_REGISTRATION_UNVERIFIED');
 if(exactArena(s)||reservedArena(s))return readPostedMicroEdition(e,{env,connect});
 const db=await connect();
 try{
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('DATABASE_IDENTITY_MISMATCH');
 await verifyEdition(db,e,s);
 const {rows}=await db.query('SELECT * FROM public."Micro_Inventory" WHERE album_edition=$1 FOR UPDATE',[s.editionId]);
 const b=rows[0];
 if(rows.length!==1||b.edition_quantity!==s.quantity||b.reserved_copies!==0||b.held_copies!==0||b.available_copies+b.issued_copies!==s.quantity)throw Error('MICRO_INVENTORY_CONFLICT');
 if(await existing(db,e,s)){await db.query('COMMIT');return s;}
 if(b.issued_copies+1!==s.copyNumber-s.firstCopy+1||b.available_copies<1)throw Error('MICRO_ISSUE_SEQUENCE_WAIT');
 const id=randomUUID(),stamp=new Date(),event=ref(e);
 await db.query('INSERT INTO public."Micro_Journal"(id,album_edition,event_ref,event_type,source_channel,quantity,source_reference,recorded_at) VALUES($1,$2,$3,$4,$5,1,$6,$7)',[id,s.editionId,event,'standard_issued','standard','commercial_sandbox_registration:'+e.registrationId,stamp]);
 for(const [account,debit,credit,balance] of [['issued',1,0,b.issued_copies+1],['available',0,1,b.available_copies-1]]){
 await db.query('INSERT INTO public."Micro_Ledger"(id,album_edition,journal_entry,posting_ref,account,debit_units,credit_units,balance_after,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),s.editionId,id,event+':'+account,account,debit,credit,balance,stamp]);
 }
 await db.query('INSERT INTO public."Micro_Copy_Log"(id,album_edition,event_ref,copy_number,event_type,source_channel,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),s.editionId,event,s.copyNumber,'standard_issued','standard',stamp]);
 const updated=await db.query('UPDATE public."Micro_Inventory" SET available_copies=available_copies-1,issued_copies=issued_copies+1,as_of=$2 WHERE id=$1 RETURNING available_copies,issued_copies',[b.id,stamp]);
 if(updated.rows[0]?.issued_copies!==s.copyNumber-s.firstCopy+1||updated.rows[0]?.available_copies!==s.quantity-(s.copyNumber-s.firstCopy+1)||!await existing(db,e,s))throw Error('MICRO_POST_READBACK_FAILED');
 await db.query('COMMIT');return s;
 }catch(error){await db.query('ROLLBACK').catch(()=>{});throw error;}
 finally{await db.end();}
}
export async function readPostedMicroEdition(e,{env=process.env,connect=()=>open(env)}={}){
 const s=requireMicroEdition(e);if(!s)return null;
 const db=await connect();
 try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('DATABASE_IDENTITY_MISMATCH');
 const edition=await verifyEdition(db,e,s);
 if(reservedArena(s)){
  const proof=await readReservedArenaIssued(db,e);
  if(!['Rare','Common'].includes(proof.microRarity))throw Error('RESERVED_MICRO_RARITY_INVALID');
  return {...s,reservedRarity:proof.microRarity,reservedManifestId:proof.manifestId};
 }
 if(!(exactArena(s)?await existingArenaStandard(db,e,s,edition):await existing(db,e,s)))throw Error('MICRO_LEDGER_POST_REQUIRED');
 return s;
 }finally{await db.end();}
}


