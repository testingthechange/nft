import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const album='ALBUM-BETA-share_899098',share='share_899098',qty=2500,roomId='f5f046fe-8903-4549-8930-ce1543032c37';
const tables=['Micro_Journal','Micro_Ledger','Micro_Copy_Log','Micro_Inventory'];
const get=async(db,q,p=[]) => (await db.query(q,p)).rows;
const one=async(db,q,p=[])=>{const r=await get(db,q,p);if(r.length!==1)throw Error('PROJECT_GIVE_EXPECTED_ONE_ROW');return r[0];};
const ensure=(valid,code)=>{if(!valid)throw Error(code);};
export function validateSource(c,m,counts){
 ensure(c.album_id===album&&c.album_title==='Project Give'&&c.status==='draft'&&['arena','pending'].includes(c.release_type)&&c.schedule_hold===true&&c.edition_locked===false&&c.release_type_locked===false,'PROJECT_GIVE_CAMPAIGN_NOT_HELD');
 ensure(m.share_id===share&&m.manifest_id===c.manifest_id&&m.status==='holding'&&['pending','arena'].includes(m.release_type),'PROJECT_GIVE_COMMERCIAL_NOT_HELD');
 ensure(Object.values(counts).every(n=>Number(n)===0&&n!==null),'PROJECT_GIVE_COMMERCIAL_HISTORY_EXISTS');
}
const readCampaign=async(db,lock='')=>one(db,`SELECT * FROM public."AJINE_Album_Campaigns" WHERE album_id=$1 ${lock}`,[album]);
const source=async db=>({m:await one(db,`SELECT share_id,"publishId" AS manifest_id,status_ AS status,release_type FROM public.player_manifests WHERE share_id=$1 ORDER BY id DESC LIMIT 1`,[share]),counts:await one(db,`SELECT (SELECT count(*)::int FROM public.ajine_sandbox_registrations WHERE share_id=$1) AS registrations,
 COALESCE((SELECT last_copy_number FROM public.ajine_sandbox_album_copy_counters WHERE share_id=$1),0) AS counter,
 (SELECT count(*)::int FROM public.ajine_album_copy_counters WHERE share_id IN ($1,$2)) AS production,
 (SELECT count(*)::int FROM public.ajine_album_arena_ledger WHERE album_id IN ($1,$2)) AS arena,
 (SELECT count(*)::int FROM public.ajine_album_arena_slots WHERE album_id IN ($1,$2) AND active) AS slots`,[share,album])});
export function buildOpening(editionId,stamp){
 ensure(Number.isSafeInteger(editionId)&&editionId>0,'PROJECT_GIVE_EDITION_ID_INVALID');
 const ref='micro-v2:edition-opening:'+editionId,j=randomUUID();
 return {Micro_Journal:[{id:j,album_edition:editionId,event_ref:ref,event_type:'opening_supply',source_channel:'edition',quantity:qty,source_reference:'Edition_Micro:'+editionId,recorded_at:stamp}],Micro_Ledger:[['available',qty,0],['edition_supply',0,qty]].map(([account,debit_units,credit_units])=>({id:randomUUID(),album_edition:editionId,journal_entry:j,posting_ref:ref+':'+account,account,debit_units,credit_units,balance_after:qty,recorded_at:stamp})),Micro_Copy_Log:[],Micro_Inventory:[{id:randomUUID(),album_edition:editionId,edition_quantity:qty,available_copies:qty,reserved_copies:0,issued_copies:0,held_copies:0,as_of:stamp}]};
}
const editionValid=(e,c)=>e.album_campaign===c.id&&e.edition_number===1&&e.edition_quantity===qty&&e.first_copy_number===1&&e.last_copy_number===qty&&/^#[0-9a-f]{6}$/i.test(e.backside_color??'');
export function validateDraftRoom(r,allowedEditions){
 ensure(r.id===roomId&&r.room_number==='BETA-GIVEAWAY-002'&&r.state==='draft'&&allowedEditions.includes(r.album_edition)&&r.entry_capacity===10&&r.offer_quantity===10&&r.distribution_type==='giveaway'&&r.price_cents===0&&r.micro_selection==='common_sequential'&&r.macro_selection==='common'&&r.reservation_request==null&&r.reserved_pairs==null&&r.reservation_summary==null&&r.offer_lines==null,'PROJECT_GIVE_ROOM_NOT_UNTOUCHED');
}
const readReports=async(db,id)=>Object.fromEntries(await Promise.all(tables.map(async t=>[t,await get(db,`SELECT * FROM public."${t}" WHERE album_edition=$1`,[id])])));
function validateOpening(r,id){
 const [j]=r.Micro_Journal,[b]=r.Micro_Inventory,ref='micro-v2:edition-opening:'+id;
 ensure(r.Micro_Journal.length===1&&r.Micro_Inventory.length===1&&r.Micro_Copy_Log.length===0&&r.Micro_Ledger.length===2&&j.event_ref===ref&&j.event_type==='opening_supply'&&j.source_channel==='edition'&&j.source_reference==='Edition_Micro:'+id&&j.quantity===qty&&b.edition_quantity===qty&&b.available_copies===qty&&b.issued_copies===0&&b.reserved_copies===0&&b.held_copies===0,'PROJECT_GIVE_OPENING_CONFLICT');
 for(const [a,d,c] of [['available',qty,0],['edition_supply',0,qty]]){const p=r.Micro_Ledger.filter(x=>x.account===a);ensure(p.length===1&&p[0].journal_entry===j.id&&p[0].posting_ref===ref+':'+a&&p[0].debit_units===d&&p[0].credit_units===c&&p[0].balance_after===qty,'PROJECT_GIVE_LEDGER_CONFLICT');}
}
export async function setupProjectGive(nft,commercial,{apply=false}={}){
 ensure((await one(nft,'SELECT current_database() AS name')).name==='ajine_nft_postgres'&&(await one(commercial,'SELECT current_database() AS name')).name==='directus_h9v5','DATABASE_IDENTITY_MISMATCH');
 await commercial.query('BEGIN READ ONLY');await nft.query(apply?'BEGIN':'BEGIN READ ONLY');
 try{
  await nft.query("SET LOCAL lock_timeout='5s'");
  if(apply)await nft.query('LOCK TABLE public."Edition_Micro",public."Micro_Journal",public."Micro_Ledger",public."Micro_Copy_Log",public."Micro_Inventory" IN SHARE ROW EXCLUSIVE MODE');
  const c=await readCampaign(nft,apply?'FOR UPDATE':'');const src=await source(commercial);validateSource(c,src.m,src.counts);
  ensure((await get(nft,'SELECT 1 FROM public."Abum_Registration" WHERE album_id=$1',[album])).length===0,'PROJECT_GIVE_NFT_HISTORY_EXISTS');
  const editions=await get(nft,'SELECT * FROM public."Edition_Micro" WHERE album_campaign=$1',[c.id]);ensure(editions.length<=1,'PROJECT_GIVE_MULTIPLE_EDITIONS');
  let e=editions[0];if(e)ensure(editionValid(e,c),'PROJECT_GIVE_EDITION_CONFLICT');
  let r=await one(nft,`SELECT * FROM public."Arena_Rooms" WHERE id=$1 ${apply?'FOR UPDATE':''}`,[roomId]);
  validateDraftRoom(r,[1,...(e?[e.id]:[])]);
  ensure((await get(nft,'SELECT 1 FROM ajine_private.arena_paired_reservations WHERE room_id=$1',[roomId])).length===0,'PROJECT_GIVE_ROOM_HAS_RESERVATION');
  if(apply&&!e)e=await one(nft,'INSERT INTO public."Edition_Micro"(album_campaign,edition_number,edition_quantity,first_copy_number,last_copy_number,backside_color) VALUES($1,1,$2,1,$2,$3) RETURNING *',[c.id,qty,'#E5E7EB']);
  let openingExists=false;
  if(e){const reports=await readReports(nft,e.id);openingExists=Object.values(reports).some(rows=>rows.length>0);if(openingExists)validateOpening(reports,e.id);else if(apply){for(const [table,rows] of Object.entries(buildOpening(e.id,new Date())))for(const row of rows){const keys=Object.keys(row);await nft.query(`INSERT INTO public."${table}" (${keys.join(',')}) VALUES (${keys.map((_,i)=>'$'+(i+1)).join(',')})`,keys.map(k=>row[k]));}validateOpening(await readReports(nft,e.id),e.id);}}
  if(apply){ensure(editionValid(e,c),'PROJECT_GIVE_EDITION_READBACK');if(c.release_type==='pending'){const saved=await one(nft,'UPDATE public."AJINE_Album_Campaigns" SET release_type=$2 WHERE id=$1 AND release_type=$3 AND status=$4 RETURNING release_type,status',[c.id,'arena','pending','draft']);ensure(saved.release_type==='arena'&&saved.status==='draft','PROJECT_GIVE_MODE_READBACK');}if(r.album_edition!==e.id)r=await one(nft,'UPDATE public."Arena_Rooms" SET album_edition=$2 WHERE id=$1 AND state=$3 RETURNING *',[roomId,e.id,'draft']);validateDraftRoom(r,[e.id]);const fresh=await source(commercial);validateSource(c,fresh.m,fresh.counts);ensure((await get(nft,'SELECT 1 FROM public."Abum_Registration" WHERE album_id=$1',[album])).length===0,'PROJECT_GIVE_NFT_HISTORY_EXISTS');}
  await nft.query(apply?'COMMIT':'ROLLBACK');await commercial.query('ROLLBACK');
  return {validated:true,applied:apply,album,editionId:e?.id??null,editionQuantity:qty,available:qty,issued:0,reserved:0,openingAlreadyPresent:openingExists,roomId,roomEdition:r.album_edition,roomCapacity:10,offerQuantity:10,priceCents:0,campaignStatus:'draft',releaseType:apply?'arena':c.release_type,roomOpened:false,inventoryReserved:false,mintAuthorized:false};
 }catch(e){await nft.query('ROLLBACK').catch(()=>{});await commercial.query('ROLLBACK').catch(()=>{});throw e;}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');ensure(process.argv.slice(2).every(x=>x==='--apply')&&(!apply||process.env.AJINE_CONFIRM_PROJECT_GIVE_SETUP==='YES'),'PROJECT_GIVE_EXPLICIT_CONFIRMATION_REQUIRED');
 const nftUrl=process.env.AJINE_CAMPAIGN_DATABASE_URL,commercialUrl=process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL;
 ensure(nftUrl&&commercialUrl,'NFT_AND_COMMERCIAL_READONLY_DATABASE_URLS_REQUIRED');const {default:pg}=await import('pg');
 const opts=connectionString=>({connectionString,connectionTimeoutMillis:7000,statement_timeout:20000});const nft=new pg.Client(opts(nftUrl)),commercial=new pg.Client(opts(commercialUrl));
 try{await nft.connect();await commercial.connect();console.log(JSON.stringify(await setupProjectGive(nft,commercial,{apply})));}finally{await nft.end().catch(()=>{});await commercial.end().catch(()=>{});}
}
