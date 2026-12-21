import {readDueReservedRooms} from './arenaReservedDropDue.mjs';
import {randomUUID} from 'node:crypto';
import {arenaRoomReservationPolicy,macroMatchesRoomSelection,planArenaRoomOfferLines,verifyArenaOfferLineReceipt} from './arenaRoomReservationPolicy.mjs';
import {planReservedArenaDrop} from './arenaRoomDrop.mjs';
import {planArenaInventoryMovement} from './arenaInventoryLifecycle.mjs';
import {foldMicroCopyLog,recognizedEditionOneCopies,supportsEditionOneRange} from './microEditionReconciliation.mjs';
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
async function verifyRootAvailable(db,root,macroSelection){
 const opening=await one(db,`SELECT first_serial,last_serial,serial_prefix FROM ajine_private.collection1_inventory_journal WHERE event_type='OPENING_BALANCE' AND account_code='INVENTORY_ASSET' AND release_code=$1 AND character_code=$2 AND rarity_tier=$3`,[root.release_code,root.character_code,root.rarity_tier]);
 if(root.root_serial<opening.first_serial||root.root_serial>opening.last_serial||!root.root_serial.startsWith(opening.serial_prefix+'-')||!/^\d{9}$/.test(root.root_serial.slice(opening.serial_prefix.length+1)))throw Error('ARENA_PAIRED_ROOT_RANGE');
 const unavailable=await read(db,`SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=$1 AND ${unavailableMacroPredicate}`,[root.root_serial]);
 // First beta rooms offer actual undiluted Commons, not diluted rare replacements.
 const replaced=await read(db,'SELECT 1 FROM public."Dilution_Serial_Log" WHERE source_serial=$1',[root.root_serial]);
 if(unavailable.length||replaced.length||!macroMatchesRoomSelection(root.rarity_tier,macroSelection))throw Error('ARENA_PAIRED_ROOT_UNAVAILABLE');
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
 return {edition,b,occupied,logs};
}
const rootFromCandidate=c=>({root_serial:c.cardSerialId,release_code:c.releaseCode,character_code:c.characterCode,rarity_tier:c.rarityTier});
// Internal transaction body. Deliberately not exported or connected to a route.
// This first DB test uses only synthetic giveaway rooms; actual winner evidence,
// claim deadlines and concurrent Standard Micro issuance still need integration.
async function reserveCommon(db,room,asOf){
 return reserveConfiguredPairs(db,room,asOf,{microSelection:'common_sequential',macroSelection:'common'});
}
async function reserveConfiguredPairs(db,room,asOf,settings){
 const policy=arenaRoomReservationPolicy({...settings,distributionType:room.distributionType,priceCents:room.priceCents});
 const {edition,b,occupied,logs}=await readMicro(db,room.albumEdition);
 if(!supportsEditionOneRange(edition))throw Error('ARENA_PAIRED_EDITION_REQUIRED');
 const selections=planMicroCopySelection({edition,inventory:b,occupiedCopies:occupied,quantity:room.offerQuantity,selection:{mode:policy.microSelection},rarityInventory:{albumEdition:edition.id,complete:true,verified:true,rareCopies:recognizedEditionOneCopies(edition).map(x=>({copyNumber:x.copyNumber,rarity:'recognized_pattern'}))}});
 const before=await macroBalances(db),units=[];
 // Select and write each under the same lock. Subsequent selections exclude this
 // transaction's own reservations. A failed candidate rolls back the entire room.
 for(const copyNumber of selections.copyNumbers){
  let root;
  for(let attempt=0;attempt<100;attempt++){
   const candidate=rootFromCandidate(await selectAvailableCollection1Candidate({db,...policy.macroSelector}));
   if((await read(db,'SELECT 1 FROM public."Dilution_Serial_Log" WHERE source_serial=$1',[candidate.root_serial])).length===0){root=candidate;break;}
  }
  if(!root)throw Error('ARENA_PAIRED_ELIGIBLE_STOCK_EXHAUSTED');
  await verifyRootAvailable(db,root,policy.macroSelection);
  const u={reservationId:randomUUID(),roomId:room.id,albumEdition:room.albumEdition,copyNumber,macroSerial:root.root_serial,microState:'available',macroState:'available'};
  // Each one-unit plan shares the original room ID and paired references.
  const e=planArenaInventoryMovement({room:{...room,offerQuantity:1},units:[u],action:'reserve',asOf}).entries[0];
  const prior=logs.filter(l=>l.copy_number===copyNumber).reduce((m,l)=>Math.max(m,Date.parse(l.recorded_at)||0),0);
  const stamp=new Date(Math.max(Date.parse(asOf),prior+1));
  await db.query(`INSERT INTO ajine_private.arena_paired_reservations(id,room_id,album_edition,copy_number,root_serial,release_code,character_code,rarity_tier,state,created_at)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,'reserved',$9)`,[u.reservationId,room.id,room.albumEdition,copyNumber,root.root_serial,root.release_code,root.character_code,root.rarity_tier,stamp]);
  await microPost(db,b,e,stamp);await macroTransfer(db,e,root,stamp);
  units.push({...u,macroRarity:root.rarity_tier,macroRelease:root.release_code,macroCharacter:root.character_code,microState:'reserved',macroState:'reserved'});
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


// Caller owns the transaction. All new rooms first lock the same Macro and
// Micro authorities as the reservation writer. Drop NEVER calls reserveCommon,
// selects a Macro candidate, prints, or changes the pairs awarded to winners.
async function dropReservedRoom(db,roomId,{asOf,random,fullGiveaway=false}={}){
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const r=await one(db,'SELECT * FROM public."Arena_Rooms" WHERE id=$1 FOR UPDATE',[roomId]);
 const t=await one(db,'SELECT * FROM ajine_private.arena_reserved_room_terms WHERE room_id=$1 FOR UPDATE',[roomId]);
 if(r.reservation_request?.status!=='succeeded'||r.album_edition!==t.album_edition||r.offer_quantity!==t.offer_quantity||r.entry_capacity!==t.entry_capacity||r.distribution_type!==t.distribution_type||r.price_cents!==t.price_cents||new Date(r.drop_at).getTime()!==new Date(t.drop_at).getTime()||new Date(r.claim_deadline).getTime()!==new Date(t.claim_deadline).getTime())throw Error('ARENA_DROP_ROOM_TERMS_CONFLICT');
 const prior=await read(db,'SELECT * FROM ajine_private.arena_reserved_drop_runs WHERE room_id=$1',[roomId]);
 if(prior.length){
  const p=prior[0];
  const saved=await read(db,'SELECT reservation_id,entry_id,position FROM ajine_private.arena_reserved_drop_awards WHERE room_id=$1 ORDER BY position',[roomId]);
  if(prior.length!==1||p.offered_count!==t.offer_quantity||saved.length!==p.winner_count||r.state==='entry_open'||r.state==='draft')throw Error('ARENA_DROP_REPLAY_CONFLICT');
  return {roomId,entrants:p.entrant_count,winners:p.winner_count,released:p.release_count,awards:saved,replayed:true,newInventorySelections:0};
 }
 const at=asOf??new Date((await one(db,'SELECT clock_timestamp() AS now')).now).toISOString();
 const room={id:r.id,albumEdition:r.album_edition,offerQuantity:r.offer_quantity,distributionType:r.distribution_type,state:r.state,entryCapacity:t.entry_capacity,priceCents:t.price_cents,dropAt:new Date(t.drop_at).toISOString(),claimDeadline:new Date(t.claim_deadline).toISOString()};
 const current=await readMicro(db,room.albumEdition),before=await macroBalances(db);
 const rows=await read(db,`SELECT p.*,
 EXISTS(SELECT 1 FROM public."Micro_Copy_Log" l WHERE l.album_edition=p.album_edition AND l.copy_number=p.copy_number AND l.event_type='arena_room_reserved' AND l.event_ref='arena-room:'||p.room_id::text||':'||p.id::text||':reserve:micro') AS micro_reservation,
 EXISTS(SELECT 1 FROM ajine_private.collection1_inventory_journal j WHERE j.card_serial_id=p.root_serial AND j.release_code=p.release_code AND j.character_code=p.character_code AND j.rarity_tier=p.rarity_tier AND j.event_type='ARENA_ROOM_RESERVED' AND j.source_reference='arena-room:'||p.room_id::text||':'||p.id::text||':reserve' AND ${unavailableMacroPredicate}) AS macro_reservation
 FROM ajine_private.arena_paired_reservations p WHERE p.room_id=$1 ORDER BY p.copy_number FOR UPDATE OF p`,[roomId]);
 if(!receiptMatches(r.reserved_pairs,rows))throw Error('ARENA_DROP_RECEIPT_CONFLICT');
 if(rows.some(x=>x.micro_reservation!==true||x.macro_reservation!==true))throw Error('ARENA_DROP_ORIGINAL_PAIR_JOURNAL_MISSING');
 // An issued/released or wrong-edition pair before Drop is a blocker.
 const units=rows.map(x=>({reservationId:x.id,roomId:x.room_id,albumEdition:x.album_edition,copyNumber:x.copy_number,macroSerial:x.root_serial,microState:x.state,macroState:x.state}));
 if(units.some(u=>!current.occupied.some(x=>x.copyNumber===u.copyNumber&&x.state==='reserved')))throw Error('ARENA_DROP_MICRO_RESERVATION_MISSING');
 const entrants=(await read(db,'SELECT id,room_id,owner_ref,entered_at FROM ajine_private.arena_reserved_room_entries WHERE room_id=$1',[roomId])).map(x=>({entryId:x.id,roomId:x.room_id,ownerRef:x.owner_ref,enteredAt:new Date(x.entered_at).toISOString()}));
 const plan=planReservedArenaDrop({room,units,entries:entrants,asOf:at,fullGiveaway,...(random?{random}:{})});
 await db.query('INSERT INTO ajine_private.arena_reserved_drop_runs(room_id,entrant_count,offered_count,winner_count,release_count,dropped_at) VALUES($1,$2,$3,$4,$5,$6)',[roomId,plan.entrants,plan.offerQuantity,plan.awards.length,plan.unassigned.length,new Date(at)]);
 for(const a of plan.awards)await db.query('INSERT INTO ajine_private.arena_reserved_drop_awards(room_id,entry_id,reservation_id,position) VALUES($1,$2,$3,$4)',[roomId,a.entryId,a.reservationId,a.position]);
 if(plan.unassigned.length){
  await terminal(db,{...room,state:'entry_closed'},plan.unassigned,'release',at,{verified:true,kind:'unassigned_at_drop',roomId,reservationIds:plan.unassigned.map(u=>u.reservationId)});
  await refreshArenaMacroReports(db);
 }
 const final=(await readMicro(db,room.albumEdition)).b,after=await macroBalances(db),n=plan.unassigned.length;
 if(final.available_copies!==current.b.available_copies+n||final.reserved_copies!==current.b.reserved_copies-n||final.issued_copies!==current.b.issued_copies||final.held_copies!==current.b.held_copies||
  after.available!==before.available+n||after.reserved!==before.reserved-n||after.issued!==before.issued)throw Error('ARENA_DROP_BALANCE_CONFLICT');
 const saved=await read(db,'SELECT reservation_id,entry_id,position FROM ajine_private.arena_reserved_drop_awards WHERE room_id=$1 ORDER BY position',[roomId]);
 if(saved.length!==plan.awards.length||saved.some((x,i)=>x.reservation_id!==plan.awards[i].reservationId||x.entry_id!==plan.awards[i].entryId||x.position!==i+1))throw Error('ARENA_DROP_AWARD_READBACK');
 await one(db,'UPDATE public."Arena_Rooms" SET state=$2 WHERE id=$1 AND state=$3 RETURNING id',[roomId,plan.nextState,'entry_open']);
 return {roomId,entrants:plan.entrants,winners:plan.awards.length,released:n,awards:saved,replayed:false,newInventorySelections:0};
}
// Private transactional API for the scheduled worker; no public execution endpoint.
export async function runReservedArenaDrop(db,{roomId,fullGiveaway=false}={}){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(roomId??''))throw Error('ARENA_DROP_ROOM_ID_INVALID');
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout='5s'");
  const result=await dropReservedRoom(db,roomId,{fullGiveaway});
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query('COMMIT');
  return result;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
// Exercise the existing reservation writer + new Drop + replay against real
// inventory, with fake entries ONLY inside an explicitly rolled-back transaction.
export async function dryRunReservedArenaDrop(db,{editionId=2,pairedMigration,dropMigration,controlsMigration}={}){
 if(!Number.isSafeInteger(editionId)||editionId<1||typeof pairedMigration!=='string'||!pairedMigration.includes('arena_paired_reservations')||typeof dropMigration!=='string'||!dropMigration.includes('arena_reserved_drop_runs'))throw Error('ARENA_DROP_DRY_RUN_INVALID');
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout='5s'");
  await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
  await ensureRoomSchema(db,{pairedMigration,dropMigration,controlsMigration});
  const initial=(await readMicro(db,editionId)).b,macroInitial=await macroBalances(db);
  const id=randomUUID(),now=Date.now(),asOf=new Date(now).toISOString(),dropAt=new Date(now+3600000).toISOString(),claimDeadline=new Date(now+86400000).toISOString();
  await db.query('INSERT INTO public."Arena_Rooms"(id,room_number,album_edition,offer_quantity,distribution_type,drop_at,state,entry_capacity,price_cents,claim_deadline,micro_selection,macro_selection) VALUES($1,$2,$3,3,$4,$5,$6,3,0,$7,$8,$9)',[id,'ROLLBACK-DROP-'+id,editionId,'giveaway',dropAt,'draft',claimDeadline,'common_sequential','common']);
  const receipt=await reserveRoomDraft(db,id);
  const units=receipt.pairs;
  await db.query("SELECT set_config('ajine.arena_room_request','yes',true)");
  await db.query('UPDATE public."Arena_Rooms" SET reservation_request=$2::jsonb WHERE id=$1',[id,JSON.stringify({status:'succeeded',requestedAt:asOf,updatedAt:asOf})]);
  await db.query("SELECT set_config('ajine.arena_room_request','no',true)");
  if((await readDueReservedRooms(db,{asOf:dropAt,roomId:id})).length)throw Error('ARENA_DROP_RESERVED_NOT_DUE');
  await db.query('UPDATE public."Arena_Rooms" SET state=$2 WHERE id=$1',[id,'entry_open']);
  if((await readDueReservedRooms(db,{asOf,roomId:id})).length||
    (await readDueReservedRooms(db,{asOf:dropAt,roomId:id}))[0]!==id||
    (await readDueReservedRooms(db,{asOf:claimDeadline,roomId:id})).length)throw Error('ARENA_DROP_SCHEDULE_TEST_FAILED');
  for(let i=0;i<2;i++)await db.query('INSERT INTO ajine_private.arena_reserved_room_entries(room_id,id,owner_ref,entered_at) VALUES($1,$2,$3,$4)',[id,randomUUID(),'user_Rollback'+i,new Date(now+1)]);
  const result=await dropReservedRoom(db,id,{asOf:dropAt,random:()=>0});
  const replay=await dropReservedRoom(db,id,{asOf:dropAt,random:()=>{throw Error('DROP_RANDOM_REPLAY');}});
  if((await readDueReservedRooms(db,{asOf:dropAt,roomId:id})).length)throw Error('ARENA_DROP_STILL_DUE');
  const final=(await readMicro(db,editionId)).b,macroFinal=await macroBalances(db);
  if(result.winners!==2||result.released!==1||!replay.replayed||JSON.stringify(result.awards)!==JSON.stringify(replay.awards)||result.awards.some(a=>!units.some(u=>u.reservationId===a.reservation_id))||
   final.available_copies!==initial.available_copies-2||final.reserved_copies!==initial.reserved_copies+2||final.issued_copies!==initial.issued_copies||
   macroFinal.available!==macroInitial.available-2||macroFinal.reserved!==macroInitial.reserved+2||macroFinal.issued!==macroInitial.issued)throw Error('ARENA_DROP_DRY_RUN_MISMATCH');
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query('ROLLBACK');
  return {editionId,offered:3,entrants:2,winners:2,released:1,newInventorySelectionsAtDrop:0,scheduleVerified:true,microBalanced:true,macroBalanced:true,replayStable:true,rolledBack:true,inventoryChanged:false,roomOpened:false};
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}


const isRoomId=id=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id??'');
function roomReceipt(units,edition){
 const patterns=new Map(recognizedEditionOneCopies(edition).map(x=>[x.copyNumber,x.groups]));
 return units.map(u=>({reservationId:u.reservationId,...(u.offerLine?{offerLine:u.offerLine}:{}),microCopyNumber:u.copyNumber,microRarity:patterns.has(u.copyNumber)?'Rare':'Common',microPatterns:patterns.get(u.copyNumber)??[],macroSerial:u.macroSerial,macroRarity:u.macroRarity,macroRelease:u.macroRelease,macroCharacter:u.macroCharacter})).sort((a,b)=>a.microCopyNumber-b.microCopyNumber);
}
function receiptMatches(receipt,actual){
 return Array.isArray(receipt)&&receipt.length===actual.length&&receipt.every((r,i)=>r.reservationId===actual[i].id&&r.microCopyNumber===actual[i].copy_number&&r.macroSerial===actual[i].root_serial&&r.macroRarity===actual[i].rarity_tier&&r.macroRelease===actual[i].release_code&&r.macroCharacter===actual[i].character_code);
}
// Admin-only transaction body. A saved Directus draft is inert until explicit
// reservation. No entry opens and no NFT, registration, or payment is created.
async function reserveRoomDraft(db,roomId){
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const r=await one(db,'SELECT * FROM public."Arena_Rooms" WHERE id=$1 FOR UPDATE',[roomId]);
 if(r.state==='reserved'){
  const actual=await read(db,'SELECT * FROM ajine_private.arena_paired_reservations WHERE room_id=$1 ORDER BY copy_number',[roomId]);
  const t=await one(db,'SELECT * FROM ajine_private.arena_reserved_room_terms WHERE room_id=$1',[roomId]);
  if(actual.length!==r.offer_quantity||actual.some(x=>x.state!=='reserved')||!receiptMatches(r.reserved_pairs,actual)||t.album_edition!==r.album_edition||t.offer_quantity!==r.offer_quantity||t.entry_capacity!==r.entry_capacity||t.price_cents!==r.price_cents||t.distribution_type!==r.distribution_type||new Date(t.drop_at).getTime()!==new Date(r.drop_at).getTime()||new Date(t.claim_deadline).getTime()!==new Date(r.claim_deadline).getTime())throw Error('ARENA_ROOM_RESERVATION_REPLAY_CONFLICT');
  if(r.reservation_summary){
   const lines=planArenaRoomOfferLines({offerQuantity:r.offer_quantity,offerLines:r.offer_lines,distributionType:r.distribution_type,priceCents:r.price_cents,microSelection:r.micro_selection,macroSelection:r.macro_selection});
   if(!verifyArenaOfferLineReceipt(lines,r.reserved_pairs)||r.reservation_summary.quantity!==actual.length)throw Error('ARENA_OFFER_LINE_REPLAY_CONFLICT');
  }
  return {roomId,quantity:actual.length,state:'reserved',pairs:r.reserved_pairs,summary:r.reservation_summary??null,replayed:true,roomOpened:false};
 }
 const now=new Date((await one(db,'SELECT clock_timestamp() AS now')).now),drop=new Date(r.drop_at),deadline=new Date(r.claim_deadline);
 if(r.state!=='draft'||r.reserved_pairs!==null||!Number.isSafeInteger(r.offer_quantity)||r.offer_quantity<1||!Number.isSafeInteger(r.entry_capacity)||r.entry_capacity<1||
 !r.drop_at||!r.claim_deadline||!Number.isFinite(drop.getTime())||!Number.isFinite(deadline.getTime())||drop<=now||deadline<=drop)throw Error('ARENA_ROOM_DRAFT_TERMS_INVALID');
 const campaign=await one(db,'SELECT a.release_type,a.status FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1',[r.album_edition]);
 if(campaign.release_type!=='arena'||campaign.status!=='published')throw Error('ARENA_ROOM_EDITION_NOT_PUBLISHED');
 const room={id:roomId,albumEdition:r.album_edition,offerQuantity:r.offer_quantity,distributionType:r.distribution_type,priceCents:r.price_cents,claimDeadline:deadline.toISOString(),state:'draft'};
 const settings={microSelection:r.micro_selection,macroSelection:r.macro_selection};
 const lines=planArenaRoomOfferLines({...settings,offerQuantity:r.offer_quantity,offerLines:r.offer_lines,distributionType:room.distributionType,priceCents:room.priceCents});
 const initial=await readMicro(db,r.album_edition);
 if(r.offer_quantity>initial.b.available_copies)throw Error('MICRO_SELECTION_INSUFFICIENT');
 if((await read(db,'SELECT 1 FROM ajine_private.arena_paired_reservations WHERE room_id=$1',[roomId])).length)throw Error('ARENA_ROOM_DRAFT_ALREADY_HAS_PAIRS');
 const units=[];
 for(const line of lines){
  const allocated=await reserveConfiguredPairs(db,{...room,offerQuantity:line.quantity},now.toISOString(),line);
  units.push(...allocated.map(u=>({...u,offerLine:line.line})));
 }
 const pairs=roomReceipt(units,initial.edition);
 if(!verifyArenaOfferLineReceipt(lines,pairs))throw Error('ARENA_OFFER_LINE_RECEIPT_CONFLICT');
 const current=await readMicro(db,r.album_edition),macro=await macroBalances(db);
 if(current.b.available_copies!==initial.b.available_copies-r.offer_quantity)throw Error('ARENA_OFFER_TOTAL_CONFLICT');
 const summary={quantity:pairs.length,lines:lines.slice().sort((a,b)=>a.line-b.line),microAvailableAfterReservation:current.b.available_copies,macroRootAvailableAfterReservation:macro.available};
 await db.query('INSERT INTO ajine_private.arena_reserved_room_terms(room_id,album_edition,offer_quantity,entry_capacity,distribution_type,price_cents,drop_at,claim_deadline) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[roomId,r.album_edition,r.offer_quantity,r.entry_capacity,r.distribution_type,r.price_cents,drop,deadline]);
 const actual=await read(db,'SELECT * FROM ajine_private.arena_paired_reservations WHERE room_id=$1 ORDER BY copy_number',[roomId]);
 if(actual.length!==r.offer_quantity||actual.some(x=>x.state!=='reserved')||!receiptMatches(pairs,actual))throw Error('ARENA_ROOM_RESERVATION_RECEIPT_CONFLICT');
 await refreshArenaMacroReports(db);
 await db.query("SELECT set_config('ajine.arena_room_reservation','yes',true)");
 const saved=await one(db,'UPDATE public."Arena_Rooms" SET state=$2,reserved_pairs=$3::jsonb,reservation_summary=$5::jsonb WHERE id=$1 AND state=$4 RETURNING state,reserved_pairs,reservation_summary',[roomId,'reserved',JSON.stringify(pairs),'draft',JSON.stringify(summary)]);
 await db.query("SELECT set_config('ajine.arena_room_reservation','no',true)");
 if(saved.state!=='reserved'||!receiptMatches(saved.reserved_pairs,actual)||!verifyArenaOfferLineReceipt(lines,saved.reserved_pairs)||saved.reservation_summary?.quantity!==pairs.length)throw Error('ARENA_ROOM_RESERVATION_READBACK');
 return {roomId,quantity:pairs.length,state:saved.state,pairs:saved.reserved_pairs,summary:saved.reservation_summary,replayed:false,roomOpened:false};
}
async function roomTransaction(db,body,{rollback=false}={}){
 await db.query('BEGIN');
 try{
  if((await one(db,'SELECT current_database() AS name')).name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
  await db.query("SET LOCAL lock_timeout='5s'");
  const result=await body();
  await db.query('SET CONSTRAINTS ALL IMMEDIATE');
  await db.query(rollback?'ROLLBACK':'COMMIT');return result;
 }catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}
}
async function ensureRoomSchema(db,{pairedMigration,dropMigration,controlsMigration}={}){
 if(!pairedMigration?.includes('arena_paired_reservations')||!dropMigration?.includes('arena_reserved_drop_runs')||!controlsMigration?.includes('reserved_pairs'))throw Error('ARENA_ROOM_MIGRATIONS_REQUIRED');
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 if(!(await one(db,"SELECT to_regclass('ajine_private.arena_paired_reservations')::text AS name")).name)await db.query(pairedMigration);
 await db.query(dropMigration);
 await db.query(controlsMigration);
}
export async function installArenaRoomReservationControls(db,migrations){
 return roomTransaction(db,async()=>{await ensureRoomSchema(db,migrations);return {schemaInstalled:true,inventoryChanged:false,roomOpened:false};});
}
export async function runArenaRoomReservation(db,{roomId}={}){
 if(!isRoomId(roomId))throw Error('ARENA_ROOM_ID_INVALID');
 return roomTransaction(db,()=>reserveRoomDraft(db,roomId));
}
export async function dryRunArenaRoomReservation(db,{editionId=2,quantity=3,mixed=false,requestGuard=false,...migrations}={}){
 if(!Number.isSafeInteger(editionId)||editionId<1||!Number.isSafeInteger(quantity)||quantity<1)throw Error('ARENA_ROOM_TEST_INVALID');
 return roomTransaction(db,async()=>{
  await ensureRoomSchema(db,migrations);
  const initial=(await readMicro(db,editionId)).b,macroInitial=await macroBalances(db);
  const now=Date.now(),drop=new Date(now+3600000),deadline=new Date(now+86400000),outputs=[];
  for(const [distribution,qty,price,micro,macro] of [['giveaway',quantity,0,'common_sequential','common'],['purchase_offer',3,0,'recognized_sequential','Rare']]){
   const id=randomUUID();
   await db.query('INSERT INTO public."Arena_Rooms"(id,room_number,album_edition,offer_quantity,distribution_type,drop_at,state,entry_capacity,price_cents,claim_deadline,micro_selection,macro_selection) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',[id,'ROLLBACK-RESERVATION-'+id,editionId,qty,distribution,drop,'draft',qty,price,deadline,micro,macro]);
   if(mixed&&distribution==='purchase_offer')await db.query('UPDATE public."Arena_Rooms" SET offer_lines=$2::jsonb WHERE id=$1',[id,JSON.stringify([{quantity:1,microSelection:'recognized_sequential',macroSelection:'common'},{quantity:1,microSelection:'common_sequential',macroSelection:'Rare'},{quantity:1,microSelection:'recognized_sequential',macroSelection:'Rare'}])]);
   if(requestGuard){
    await db.query("SELECT set_config('ajine.arena_room_request','yes',true)");
    await db.query('UPDATE public."Arena_Rooms" SET reservation_request=$2::jsonb WHERE id=$1',[id,JSON.stringify({status:'running',requestedAt:new Date(now).toISOString(),updatedAt:new Date(now).toISOString()})]);
    await db.query("SELECT set_config('ajine.arena_room_request','no',true)");
    for(const [sql,args,expected] of [
     ['UPDATE public."Arena_Rooms" SET offer_quantity=offer_quantity+1 WHERE id=$1',[id],'ARENA_ROOM_REQUEST_TERMS_LOCKED'],
     ['UPDATE public."Arena_Rooms" SET reservation_request=NULL WHERE id=$1',[id],'ARENA_ROOM_REQUEST_AUTHORITY_REQUIRED']]){
     await db.query('SAVEPOINT guard_test');
     let rejected=false;
     try{await db.query(sql,args);}catch(e){rejected=e.message===expected;}
     await db.query('ROLLBACK TO SAVEPOINT guard_test');await db.query('RELEASE SAVEPOINT guard_test');
     if(!rejected)throw Error('ARENA_ROOM_REQUEST_GUARD_TEST_FAILED');
    }
   }
   const out=await reserveRoomDraft(db,id),replay=await reserveRoomDraft(db,id);
   if(requestGuard){
    await db.query("SELECT set_config('ajine.arena_room_request','yes',true)");
    const done=await one(db,'UPDATE public."Arena_Rooms" SET reservation_request=jsonb_set(reservation_request,\'{status}\',\'"succeeded"\') WHERE id=$1 RETURNING state,reservation_request',[id]);
    await db.query("SELECT set_config('ajine.arena_room_request','no',true)");
    if(done.state!=='reserved'||done.reservation_request.status!=='succeeded')throw Error('ARENA_ROOM_REQUEST_COMPLETION_TEST_FAILED');
   }
   if(requestGuard&&distribution==='purchase_offer'){
    const verifyReject=async(sql,expected)=>{
     await db.query('SAVEPOINT pricing_test');
     let rejected=false;try{await db.query(sql,[id]);}catch(e){rejected=e.message===expected;}
     await db.query('ROLLBACK TO SAVEPOINT pricing_test');await db.query('RELEASE SAVEPOINT pricing_test');
     if(!rejected)throw Error('ARENA_PRICE_GUARD_TEST_FAILED');
    };
    await verifyReject('UPDATE public."Arena_Rooms" SET state=\'entry_open\' WHERE id=$1','ARENA_ROOM_PRICE_NOT_READY');
    await db.query('UPDATE public."Arena_Rooms" SET price_cents=3500 WHERE id=$1',[id]);
    const priced=await one(db,'SELECT price_cents FROM ajine_private.arena_reserved_room_terms WHERE room_id=$1',[id]);
    if(priced.price_cents!==3500)throw Error('ARENA_PRICE_TERMS_READBACK');
    await verifyReject('UPDATE public."Arena_Rooms" SET price_cents=3600,offer_quantity=offer_quantity+1 WHERE id=$1','ARENA_ROOM_TERMS_SEALED');
    await db.query('UPDATE public."Arena_Rooms" SET state=\'entry_open\' WHERE id=$1',[id]);
    await verifyReject('UPDATE public."Arena_Rooms" SET price_cents=3600 WHERE id=$1','ARENA_ROOM_TERMS_SEALED');
   }
   if(out.quantity!==qty||!replay.replayed||JSON.stringify(out.pairs)!==JSON.stringify(replay.pairs)||(!mixed||distribution==='giveaway')&&out.pairs.some(p=>p.microRarity!==(distribution==='giveaway'?'Common':'Rare')||!macroMatchesRoomSelection(p.macroRarity,macro)))throw Error('ARENA_ROOM_TEST_RECEIPT_CONFLICT');
   if(mixed&&distribution==='purchase_offer'&&(!out.summary||out.summary.lines.length!==3||!verifyArenaOfferLineReceipt(out.summary.lines,out.pairs)))throw Error('ARENA_MIXED_TEST_RECEIPT_CONFLICT');
   outputs.push({distribution,quantity:qty,pairs:out.pairs,summary:out.summary});
  }
  const final=(await readMicro(db,editionId)).b,macroFinal=await macroBalances(db),n=quantity+3;
  const pairs=outputs.flatMap(x=>x.pairs);
  if(new Set(pairs.map(p=>p.microCopyNumber)).size!==n||new Set(pairs.map(p=>p.macroSerial)).size!==n||final.available_copies!==initial.available_copies-n||final.reserved_copies!==initial.reserved_copies+n||final.issued_copies!==initial.issued_copies||final.held_copies!==initial.held_copies||
   macroFinal.available!==macroInitial.available-n||macroFinal.reserved!==macroInitial.reserved+n||macroFinal.issued!==macroInitial.issued)throw Error('ARENA_ROOM_TEST_BALANCE_CONFLICT');
  return {editionId,rooms:outputs.map(x=>({...x,pairs:x.pairs.length>10?x.pairs.slice(0,5):x.pairs})),totalReserved:n,...(requestGuard?{requestGuardVerified:true,pricingGuardVerified:true}:{}),microBalanced:true,macroBalanced:true,replayStable:true,rolledBack:true,inventoryChanged:false,roomOpened:false};
 },{rollback:true});
}




// Paid claim authority: exact original award, verified payment AND commercial
// ownership record. The caller is a future private server bridge, never a browser.
async function issueReservedPaidClaim(db,input){
 return issueVerifiedAward(db,input,false);
}
export async function runProjectGiveClaim(db,input){
 return roomTransaction(db,()=>issueVerifiedAward(db,input,true));
}
async function issueVerifiedAward(db,{payment,registration},gift){
 const p=payment,g=registration;
 if(gift&&(p?.kind!=='free_acceptance'||p.roomId!=='f5f046fe-8903-4549-8930-ce1543032c37'||
 p.albumId!=='ALBUM-BETA-share_899098'||p.amountCents!==0||p.paymentIntent!==null||
 p.transactionRef!=='GIVEAWAY-'+p.reservationId))throw Error('GIFT_PROOF_REQUIRED');
 const transaction=gift?p.transactionRef:p?.paymentIntent;
 if(p?.verified!==true||g?.registrationVerified!==true||g?.paymentRecordMatched!==true||g?.ownershipVerified!==true||
 !isRoomId(p.reservationId)||!isRoomId(p.roomId)||!/^cs_test_[A-Za-z0-9_]+$/.test(p.sessionId??'')||
 (!gift&&!/^pi_[A-Za-z0-9]+$/.test(p.paymentIntent??''))||!/^user_[A-Za-z0-9]+$/.test(p.ownerRef??'')||
 !/^[1-9][0-9]*$/.test(String(g.registrationId??''))||g.albumId!==p.albumId||g.copyNumber!=='COPY-BETA-'+p.copyNumber||
 g.registeredOwnerId!==p.ownerRef||g.pricePaidCents!==p.amountCents||g.orderNumber!==p.sessionId||g.purchaseTransactionId!==transaction||
 g.microEdition?.arenaReservedClaimId!==p.reservationId)throw Error('ARENA_CLAIM_OWNERSHIP_PROOF_REQUIRED');
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const r=await one(db,'SELECT * FROM public."Arena_Rooms" WHERE id=$1 FOR UPDATE',[p.roomId]);
 const t=await one(db,'SELECT * FROM ajine_private.arena_reserved_room_terms WHERE room_id=$1 FOR UPDATE',[p.roomId]);
 const h=await one(db,gift?'SELECT * FROM ajine_private.arena_reserved_giveaway_checkout WHERE reservation_id=$1 FOR UPDATE':'SELECT * FROM ajine_private.arena_reserved_claim_checkout WHERE reservation_id=$1 FOR UPDATE',[p.reservationId]);
 const root=await one(db,`SELECT p.*,n.owner_ref,n.id AS winner_id FROM ajine_private.arena_paired_reservations p
 JOIN ajine_private.arena_reserved_drop_awards w ON (w.room_id,w.reservation_id)=(p.room_id,p.id)
 JOIN ajine_private.arena_reserved_room_entries n ON (n.room_id,n.id)=(w.room_id,w.entry_id)
 WHERE p.id=$1 AND p.room_id=$2 FOR UPDATE OF p`,[p.reservationId,p.roomId]);
 const opened=gift?(await one(db,'SELECT dropped_at FROM ajine_private.arena_reserved_drop_runs WHERE room_id=$1',[p.roomId])).dropped_at:t.drop_at;
 const paid=new Date(gift?p.acceptedAt:p.paidAt),paidMs=paid.getTime(),deadline=new Date(t.claim_deadline).getTime();
 const at=new Date((await one(db,'SELECT clock_timestamp() AS now')).now);
 if(h.room_id!==p.roomId||h.owner_ref!==p.ownerRef||h.album_id!==p.albumId||h.copy_number!==p.copyNumber||
 h.price_cents!==p.amountCents||h.stripe_session_id!==p.sessionId||root.owner_ref!==p.ownerRef||
 root.copy_number!==p.copyNumber||root.album_edition!==t.album_edition||g.microEdition?.editionId!==t.album_edition||
 (gift?(t.distribution_type!=='giveaway'||!h.verified_at||new Date(h.verified_at).getTime()!==paidMs||root.rarity_tier!=='Common'):t.distribution_type!=='purchase_offer')||r.distribution_type!==t.distribution_type||r.price_cents!==t.price_cents||
 t.price_cents!==p.amountCents||(!gift&&t.price_cents<=0)||r.reservation_request?.status!=='succeeded'||
 !Number.isFinite(paidMs)||!Number.isFinite(new Date(opened).getTime())||paidMs<new Date(opened).getTime()||paidMs>=deadline||paidMs>=h.expires_at*1000)
 throw Error('ARENA_CLAIM_SEALED_TERMS_CONFLICT');
 const registrationId=String(g.registrationId);
 if(h.issued_at){
  if(root.state!=='issued'||h.registration_id!==registrationId||(!gift&&h.payment_intent!==p.paymentIntent))throw Error('ARENA_CLAIM_REPLAY_CONFLICT');
  return {reservationId:p.reservationId,copyNumber:p.copyNumber,registrationId,issued:true,replayed:true,mintAuthorized:false};
 }
 if(root.state!=='reserved'||r.state!=='claim_open')throw Error('ARENA_CLAIM_NOT_AVAILABLE');
 const receipt=r.reserved_pairs?.find(x=>x.reservationId===root.id);
 if(!receipt||!receiptMatches([receipt],[root]))throw Error('ARENA_CLAIM_RECEIPT_CONFLICT');
 const before=(await readMicro(db,t.album_edition)).b;
 await terminal(db,{id:r.id,albumEdition:t.album_edition,offerQuantity:t.offer_quantity,distributionType:t.distribution_type,priceCents:t.price_cents,claimDeadline:new Date(t.claim_deadline).toISOString(),state:r.state},
 [{reservationId:root.id,roomId:r.id,albumEdition:t.album_edition,copyNumber:root.copy_number,macroSerial:root.root_serial,microState:'reserved',macroState:'reserved',winnerId:root.winner_id}],
 'claim',paid.toISOString(),{verified:true,kind:gift?'free_acceptance':'payment_confirmed',roomId:r.id,reservationId:root.id,winnerId:root.winner_id,claimRef:p.sessionId,amountCents:p.amountCents});
 const after=(await readMicro(db,t.album_edition)).b;
 if(after.reserved_copies!==before.reserved_copies-1||after.issued_copies!==before.issued_copies+1||after.available_copies!==before.available_copies)throw Error('ARENA_CLAIM_MICRO_BALANCE');
 await refreshArenaMacroReports(db);
 if(gift)await one(db,'UPDATE ajine_private.arena_reserved_giveaway_checkout SET registration_id=$2,issued_at=$3 WHERE reservation_id=$1 AND verified_at IS NOT NULL AND issued_at IS NULL RETURNING reservation_id',[root.id,registrationId,at]);
 else await one(db,'UPDATE ajine_private.arena_reserved_claim_checkout SET payment_intent=$2,registration_id=$3,issued_at=$4 WHERE reservation_id=$1 AND issued_at IS NULL RETURNING reservation_id',[root.id,p.paymentIntent,registrationId,at]);
 const remaining=await one(db,"SELECT count(*)::int AS n FROM ajine_private.arena_paired_reservations WHERE room_id=$1 AND state='reserved'",[r.id]);
 if(remaining.n===0)await one(db,`UPDATE public."Arena_Rooms" SET state='closed' WHERE id=$1 AND state='claim_open' RETURNING id`,[r.id]);
 return {reservationId:p.reservationId,copyNumber:p.copyNumber,registrationId,issued:true,replayed:false,mintAuthorized:false};
}
export async function runReservedPaidClaim(db,input){
 return roomTransaction(db,()=>issueReservedPaidClaim(db,input));
}

// Synthetic paid winner only; all schema, room, stock and journal writes roll back.
export async function dryRunReservedPaidClaim(db,{editionId=2,claimMigration,...migrations}={}){
 if(!Number.isSafeInteger(editionId)||editionId<1||!claimMigration?.includes('arena_reserved_claim_checkout'))throw Error('ARENA_CLAIM_TEST_INVALID');
 return roomTransaction(db,async()=>{
  await ensureRoomSchema(db,migrations);await db.query(claimMigration);
  const initial=(await readMicro(db,editionId)).b,macroInitial=await macroBalances(db);
  const id=randomUUID(),now=Date.now(),drop=new Date(now+3600000),deadline=new Date(now+86400000);
  await db.query(`INSERT INTO public."Arena_Rooms"(id,room_number,album_edition,offer_quantity,distribution_type,drop_at,state,entry_capacity,price_cents,claim_deadline,micro_selection,macro_selection)
  VALUES($1,$2,$3,1,'purchase_offer',$4,'draft',2,3500,$5,'recognized_sequential','common')`,[id,'ROLLBACK-CLAIM-'+id,editionId,drop,deadline]);
  const receipt=await reserveRoomDraft(db,id),pair=receipt.pairs[0];
  await db.query("SELECT set_config('ajine.arena_room_request','yes',true)");
  await db.query('UPDATE public."Arena_Rooms" SET reservation_request=$2::jsonb WHERE id=$1',[id,JSON.stringify({status:'succeeded'})]);
  await db.query("SELECT set_config('ajine.arena_room_request','no',true)");
  await db.query(`UPDATE public."Arena_Rooms" SET state='entry_open' WHERE id=$1`,[id]);
  for(let i=0;i<2;i++)await db.query('INSERT INTO ajine_private.arena_reserved_room_entries(room_id,id,owner_ref,entered_at) VALUES($1,$2,$3,clock_timestamp())',[id,randomUUID(),'user_ClaimRollback'+i]);
  const dropped=await dropReservedRoom(db,id,{asOf:drop.toISOString(),random:()=>0});
  const winner=await one(db,'SELECT owner_ref FROM ajine_private.arena_reserved_room_entries WHERE room_id=$1 AND id=$2',[id,dropped.awards[0].entry_id]);
  const a=await one(db,'SELECT a.album_id FROM public."Edition_Micro" e JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign WHERE e.id=$1',[editionId]);
  const session='cs_test_Rollback'+id.replaceAll('-',''),intent='pi_Rollback'+id.replaceAll('-','');
  await db.query(`INSERT INTO ajine_private.arena_reserved_claim_checkout(reservation_id,room_id,owner_ref,album_id,copy_number,price_cents,expires_at,stripe_session_id)
  VALUES($1,$2,$3,$4,$5,3500,$6,$7)`,[pair.reservationId,id,winner.owner_ref,a.album_id,pair.microCopyNumber,Math.floor(deadline.getTime()/1000),session]);
  const payment={verified:true,reservationId:pair.reservationId,roomId:id,ownerRef:winner.owner_ref,albumId:a.album_id,copyNumber:pair.microCopyNumber,amountCents:3500,sessionId:session,paymentIntent:intent,paidAt:new Date(drop.getTime()+1000).toISOString()};
  const registration={registrationVerified:true,paymentRecordMatched:true,ownershipVerified:true,registrationId:'999999999999999999',albumId:a.album_id,copyNumber:'COPY-BETA-'+pair.microCopyNumber,registeredOwnerId:winner.owner_ref,pricePaidCents:3500,orderNumber:session,purchaseTransactionId:intent,microEdition:{editionId,arenaReservedClaimId:pair.reservationId}};
  let rejected=false;
  try{await issueReservedPaidClaim(db,{payment,registration:{...registration,copyNumber:'COPY-BETA-1'}});}catch(e){rejected=e.message==='ARENA_CLAIM_OWNERSHIP_PROOF_REQUIRED';}
  if(!rejected)throw Error('ARENA_CLAIM_PROOF_TEST_FAILED');
  const issued=await issueReservedPaidClaim(db,{payment,registration}),replay=await issueReservedPaidClaim(db,{payment,registration});
  const final=(await readMicro(db,editionId)).b,macroFinal=await macroBalances(db);
  if(!issued.issued||issued.replayed||!replay.replayed||issued.copyNumber!==pair.microCopyNumber||
   final.available_copies!==initial.available_copies-1||final.reserved_copies!==initial.reserved_copies||final.issued_copies!==initial.issued_copies+1||
   macroFinal.available!==macroInitial.available-1||macroFinal.reserved!==macroInitial.reserved||macroFinal.issued!==macroInitial.issued+1)throw Error('ARENA_CLAIM_TEST_BALANCE');
  return {editionId,priceCents:3500,offered:1,entrants:2,winners:1,issued:1,copyNumber:issued.copyNumber,proofGuardVerified:true,replayStable:true,microBalanced:true,macroBalanced:true,rolledBack:true,inventoryChanged:false,realStripePayment:false,mintAuthorized:false};
 },{rollback:true});
}
export async function installReservedClaimCheckout(db,claimMigration){
 if(!claimMigration?.includes('arena_reserved_claim_checkout'))throw Error('ARENA_CLAIM_MIGRATION_REQUIRED');
 return roomTransaction(db,async()=>{await db.query(claimMigration);return {schemaInstalled:true,inventoryChanged:false,checkoutOpened:false};});
}
