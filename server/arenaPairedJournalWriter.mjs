import {randomUUID} from 'node:crypto';
import {planArenaInventoryMovement} from './arenaInventoryLifecycle.mjs';
import {foldMicroCopyLog,recognizedEditionOneCopies} from './microEditionReconciliation.mjs';
import {planMicroCopySelection} from './microCopySelection.mjs';
import {selectAvailableCollection1Candidate} from './macro/collection1AvailableSelector.mjs';
import {recordCollection1MacroPrint} from './macro/collection1JournalWriter.mjs';
import {refreshArenaMacroReports} from './macro/arenaMacroReports.mjs';
import {unavailableMacroPredicate} from './macro/arenaUnavailableSerials.mjs';
const read=async(db,q,p=[]) => (await db.query(q,p)).rows;
const one=async(db,q,p=[])=>{const rows=await read(db,q,p);if(rows.length!==1)throw Error('ARENA_PAIRED_ROW_REQUIRED');return rows[0];};
const accounts=['available','reserved','issued','held'];
async function verifyMicro(db,b){
 const balances=await read(db,`SELECT account,sum(debit_units-credit_units)::int AS n FROM public."Micro_Ledger" WHERE album_edition=$1 GROUP BY account`,[b.album_edition]);
 const map=new Map(balances.map(x=>[x.account,x.n]));
 if(map.get('edition_supply')!==-b.edition_quantity||balances.some(x=>!['edition_supply',...accounts].includes(x.account))||accounts.some(a=>(map.get(a)??0)!==b[a+'_copies'])||accounts.reduce((n,a)=>n+b[a+'_copies'],0)!==b.edition_quantity)throw Error('ARENA_PAIRED_MICRO_BALANCE');
}
async function macroBalances(db){
 const r=await one(db,`SELECT COALESCE(sum(net_units) FILTER(WHERE account_code='INVENTORY_ASSET'),0)::int available,
 COALESCE(sum(net_units) FILTER(WHERE account_code='RESERVED_CARDS'),0)::int reserved,
 COALESCE(sum(net_units) FILTER(WHERE account_code='PRINTED_CARDS'),0)::int issued FROM ajine_private.macro_official_ledger WHERE accounting_scope='collection1_serial_inventory'`);
 if(Object.values(r).some(n=>!Number.isSafeInteger(n)||n<0)||r.available+r.reserved+r.issued!==40000000)throw Error('ARENA_PAIRED_MACRO_BALANCE');
 return r;
}
async function microPost(db,b,e,stamp){
 const j=randomUUID(),m=e.micro;
 if(b[e.from+'_copies']<1)throw Error('ARENA_PAIRED_MICRO_EXHAUSTED');
 b[e.from+'_copies']--;b[e.to+'_copies']++;
 await db.query('INSERT INTO public."Micro_Journal"(id,album_edition,event_ref,event_type,source_channel,quantity,source_reference,recorded_at) VALUES($1,$2,$3,$4,$5,1,$6,$7)',[j,m.albumEdition,m.eventRef,m.eventType,'arena',e.sourceReference,stamp]);
 for(const p of m.postings)await db.query('INSERT INTO public."Micro_Ledger"(id,album_edition,journal_entry,posting_ref,account,debit_units,credit_units,balance_after,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[randomUUID(),m.albumEdition,j,m.eventRef+':'+p.account,p.account,p.debitUnits,p.creditUnits,b[p.account+'_copies'],stamp]);
 await db.query('INSERT INTO public."Micro_Copy_Log"(id,album_edition,event_ref,copy_number,event_type,source_channel,recorded_at) VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),m.albumEdition,m.eventRef,m.copyNumber,m.eventType,'arena',stamp]);
}
async function macroTransfer(db,e,root,stamp,claim=false){
 const reserve=e.action==='reserve',type=reserve?'ARENA_ROOM_RESERVED':claim?'ARENA_ROOM_CLAIM_TRANSFER':'ARENA_ROOM_RELEASED';
 const ref=claim?e.sourceReference.replace(/:claim$/,':claim-transfer'):e.sourceReference;
 const event=ref+':macro',transaction=randomUUID();
 const prefix=root.root_serial.slice(0,-10);
 await db.query(`INSERT INTO ajine_private.collection1_inventory_journal
 (transaction_id,line_number,event_key,event_type,account_code,debit_units,credit_units,collection_code,release_code,character_code,rarity_tier,serial_prefix,card_serial_id,source_reference,occurred_at)
 VALUES($1,1,$2,$3,'RESERVED_CARDS',$4,$5,'STREET-PHARAOHS',$6,$7,$8,$9,NULL,$10,$11),
 ($1,2,$2,$3,'INVENTORY_ASSET',$5,$4,'STREET-PHARAOHS',$6,$7,$8,$9,$12,$10,$11)`,
 [transaction,event,type,reserve?1:0,reserve?0:1,root.release_code,root.character_code,root.rarity_tier,prefix,ref,stamp,root.root_serial]);
}
async function verifyRootAvailable(db,root){
 const opening=await one(db,`SELECT first_serial,last_serial,serial_prefix FROM ajine_private.collection1_inventory_journal WHERE event_type='OPENING_BALANCE' AND account_code='INVENTORY_ASSET' AND release_code=$1 AND character_code=$2 AND rarity_tier=$3`,[root.release_code,root.character_code,root.rarity_tier]);
 if(root.root_serial<opening.first_serial||root.root_serial>opening.last_serial||!root.root_serial.startsWith(opening.serial_prefix+'-')||!/^\d{9}$/.test(root.root_serial.slice(opening.serial_prefix.length+1)))throw Error('ARENA_PAIRED_ROOT_RANGE');
 const unavailable=await read(db,`SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=$1 AND ${unavailableMacroPredicate}`,[root.root_serial]);
 // First beta rooms offer actual undiluted Commons, not diluted rare replacements.
 const replaced=await read(db,'SELECT 1 FROM public."Dilution_Serial_Log" WHERE source_serial=$1',[root.root_serial]);
 if(unavailable.length||replaced.length||root.rarity_tier!=='Common')throw Error('ARENA_PAIRED_ROOT_UNAVAILABLE');
}
async function saveMicro(db,b,stamp){
 const r=await one(db,'UPDATE public."Micro_Inventory" SET available_copies=$2,reserved_copies=$3,issued_copies=$4,as_of=$5 WHERE id=$1 RETURNING *',[b.id,b.available_copies,b.reserved_copies,b.issued_copies,stamp]);
 if(accounts.some(a=>r[a+'_copies']!==b[a+'_copies']))throw Error('ARENA_PAIRED_MICRO_READBACK');
 await verifyMicro(db,r);
}
async function readMicro(db,editionId){
 const edition=await one(db,'SELECT * FROM public."Edition_Micro" WHERE id=$1 FOR UPDATE',[editionId]);
 const b=await one(db,'SELECT * FROM public."Micro_Inventory" WHERE album_edition=$1 FOR UPDATE',[editionId]);
 await verifyMicro(db,b);
 const logs=await read(db,'SELECT album_edition,copy_number,event_type,event_ref,recorded_at::text AS recorded_at FROM public."Micro_Copy_Log" WHERE album_edition=$1',[editionId]);
 const occupied=foldMicroCopyLog(edition,logs);
 if(accounts.filter(x=>x!=='available').some(a=>occupied.filter(x=>x.state===a).length!==b[a+'_copies']))throw Error('ARENA_PAIRED_OCCUPANCY');
 return {edition,b,occupied};
}
const rootFromCandidate=c=>({root_serial:c.cardSerialId,release_code:c.releaseCode,character_code:c.characterCode,rarity_tier:c.rarityTier});
// Internal transaction body. Deliberately not exported or connected to a route.
// This first DB test uses only synthetic giveaway rooms; actual winner evidence,
// claim deadlines and concurrent Standard Micro issuance still need integration.
async function reserveCommon(db,room,asOf){
 const {edition,b,occupied}=await readMicro(db,room.albumEdition);
 if(edition.edition_number!==1||edition.edition_quantity!==20000||edition.first_copy_number!==1||edition.last_copy_number!==20000)throw Error('ARENA_PAIRED_EDITION_REQUIRED');
 const selections=planMicroCopySelection({edition,inventory:b,occupiedCopies:occupied,quantity:room.offerQuantity,selection:{mode:'common_sequential'},rarityInventory:{albumEdition:edition.id,complete:true,verified:true,rareCopies:recognizedEditionOneCopies().map(x=>({copyNumber:x.copyNumber,rarity:'recognized_pattern'}))}});
 const before=await macroBalances(db),units=[];
 // Select and write each under the same lock. Subsequent selections exclude this
 // transaction's own reservations. A failed candidate rolls back the entire room.
 for(const copyNumber of selections.copyNumbers){
  let root;
  for(let attempt=0;attempt<100;attempt++){
   const candidate=rootFromCandidate(await selectAvailableCollection1Candidate({db,selection:'common'}));
   if((await read(db,'SELECT 1 FROM public."Dilution_Serial_Log" WHERE source_serial=$1',[candidate.root_serial])).length===0){root=candidate;break;}
  }
  if(!root)throw Error('ARENA_PAIRED_COMMON_EXHAUSTED');
  await verifyRootAvailable(db,root);
  const u={reservationId:randomUUID(),roomId:room.id,albumEdition:room.albumEdition,copyNumber,macroSerial:root.root_serial,microState:'available',macroState:'available'};
  // Each one-unit plan shares the original room ID and paired references.
  const e=planArenaInventoryMovement({room:{...room,offerQuantity:1},units:[u],action:'reserve',asOf}).entries[0];
  const stamp=new Date(asOf);
  await db.query(`INSERT INTO ajine_private.arena_paired_reservations(id,room_id,album_edition,copy_number,root_serial,release_code,character_code,rarity_tier,state,created_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,'reserved',$9)`,[u.reservationId,room.id,room.albumEdition,copyNumber,root.root_serial,root.release_code,root.character_code,root.rarity_tier,stamp]);
  await microPost(db,b,e,stamp);await macroTransfer(db,e,root,stamp);
  units.push({...u,microState:'reserved',macroState:'reserved'});
 }
 await saveMicro(db,b,new Date(asOf));
 const after=await macroBalances(db);
 if(after.available!==before.available-room.offerQuantity||after.reserved!==before.reserved+room.offerQuantity||after.issued!==before.issued)throw Error('ARENA_PAIRED_RESERVE_BALANCE');
 return units;
}
async function terminal(db,room,units,action,asOf,evidence){
 const {b}=await readMicro(db,room.albumEdition),before=await macroBalances(db);
 const plan=planArenaInventoryMovement({room,units,action,asOf,evidence});
 for(const e of plan.entries){
  const root=await one(db,'SELECT * FROM ajine_private.arena_paired_reservations WHERE id=$1 AND room_id=$2 AND state=$3 FOR UPDATE',[e.reservationId,room.id,'reserved']);
  if(root.album_edition!==room.albumEdition||root.copy_number!==e.micro.copyNumber||root.root_serial!==e.macro.cardSerialId)throw Error('ARENA_PAIRED_IDENTITY_CONFLICT');
  const stamp=new Date(Math.max(Date.parse(asOf),new Date(root.created_at).getTime()+1));
  await microPost(db,b,e,stamp);
  // Preserve legacy PRINT_CONFIRMED for all artwork/serial consumers. Claim
  // clearing and print are inside one transaction, so net reserved -> printed.
  await macroTransfer(db,e,root,stamp,action==='claim');
  const updated=await one(db,'UPDATE ajine_private.arena_paired_reservations SET state=$2,terminal_at=$3 WHERE id=$1 AND state=$4 RETURNING id',[root.id,action==='claim'?'issued':'released',stamp,'reserved']);
  if(updated.id!==root.id)throw Error('ARENA_PAIRED_TERMINAL_READBACK');
  if(action==='claim')await recordCollection1MacroPrint(db,{requestId:e.sourceReference,candidate:{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:root.release_code,characterCode:root.character_code,rarityTier:root.rarity_tier,cardSerialId:root.root_serial}});
 }
 await saveMicro(db,b,new Date(asOf));
 const after=await macroBalances(db),n=units.length;
 if(after.reserved!==before.reserved-n||after.available!==before.available+(action==='release'?n:0)||after.issued!==before.issued+(action==='claim'?n:0))throw Error('ARENA_PAIRED_TERMINAL_BALANCE');
}
// Entire test, including the temporary room and journal writes, rolls back.
// Explicitly no apply switch. A dedicated idle client is required.
export async function dryRunPairedArenaJournal(db,{editionId=2,quantity=2,migrationSql}={}){
 if(!Number.isSafeInteger(editionId)||editionId<1||!Number.isSafeInteger(quantity)||quantity<2||quantity>200||typeof migrationSql!=='string'||!migrationSql.includes('arena_paired_reservations'))throw Error('ARENA_PAIRED_DRY_RUN_INVALID');
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout = '5s'");
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  // Apply additive DDL within this rollback-only transaction to test it.
  if(!(await one(db,"SELECT to_regclass('ajine_private.arena_paired_reservations')::text AS name")).name)await db.query(migrationSql);
  const id=randomUUID(),now=Date.now(),asOf=new Date(now).toISOString(),claimDeadline=new Date(now+86400000).toISOString();
  const room={id,albumEdition:editionId,offerQuantity:quantity,distributionType:'giveaway',priceCents:0,claimDeadline,state:'draft'};
  await db.query('INSERT INTO public."Arena_Rooms"(id,room_number,album_edition,offer_quantity,distribution_type,drop_at,state) VALUES($1,$2,$3,$4,$5,$6,$7)',[id,'ROLLBACK-'+id,editionId,quantity,'giveaway',new Date(now+3600000),'draft']);
  const initial=await readMicro(db,editionId),initialMacro=await macroBalances(db);
  if(initial.b.reserved_copies!==0||initialMacro.reserved!==0)throw Error('ARENA_PAIRED_ACTIVE_RESERVATIONS');
  const units=await reserveCommon(db,room,asOf),claim={...units[0],winnerId:'ROLLBACK-WINNER'};
  await terminal(db,{...room,state:'claim_open'},[claim],'claim',new Date(now+1000).toISOString(),{verified:true,roomId:id,reservationId:claim.reservationId,winnerId:claim.winnerId,claimRef:'rollback-acceptance',amountCents:0,kind:'free_acceptance'});
  await terminal(db,{...room,state:'cancelled'},units.slice(1),'release',new Date(now+2000).toISOString());
  const final=await readMicro(db,editionId),finalMacro=await macroBalances(db);
  if(final.b.available_copies!==initial.b.available_copies-1||final.b.issued_copies!==initial.b.issued_copies+1||final.b.reserved_copies!==initial.b.reserved_copies||finalMacro.available!==initialMacro.available-1||finalMacro.issued!==initialMacro.issued+1||finalMacro.reserved!==initialMacro.reserved)throw Error('ARENA_PAIRED_FINAL_BALANCE');
  const prefix='arena-room:'+id+':';
  const microProof=await one(db,`SELECT count(*)::int AS n,COALESCE(sum(j.quantity),0)::int AS qty FROM public."Micro_Journal" j WHERE left(j.event_ref,length($1))=$1`,[prefix]);
  const microBad=await one(db,`SELECT count(*)::int AS n FROM (SELECT j.id FROM public."Micro_Journal" j LEFT JOIN public."Micro_Ledger" l ON l.journal_entry=j.id WHERE left(j.event_ref,length($1))=$1 GROUP BY j.id,j.quantity HAVING count(l.id)<>2 OR sum(l.debit_units)<>j.quantity OR sum(l.credit_units)<>j.quantity) bad`,[prefix]);
  if(microProof.n!==quantity*2||microProof.qty!==quantity*2||microBad.n!==0)throw Error('ARENA_PAIRED_MICRO_JOURNAL_READBACK');
  await refreshArenaMacroReports(db);
  const macroProof=await one(db,`SELECT count(*)::int AS n,COALESCE(sum(debit_units),0)::int AS debits,COALESCE(sum(credit_units),0)::int AS credits FROM public."Macro_Journal" WHERE left(source_reference,length($1))=$1`,[prefix]);
  if(macroProof.n!==(quantity*2+1)*2||macroProof.debits!==quantity*2+1||macroProof.credits!==quantity*2+1)throw Error('ARENA_PAIRED_MACRO_JOURNAL_READBACK');
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query('ROLLBACK');
  return {editionId,reserved:quantity,claimed:1,released:quantity-1,microBalanced:true,macroBalanced:true,rolledBack:true,inventoryChanged:false,journalChanged:false,roomOpened:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
