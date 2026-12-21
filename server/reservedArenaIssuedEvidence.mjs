// Read-only authority for the exact pair already issued by the reserved-room claim.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const one=async(db,sql,args)=>{const {rows}=await db.query(sql,args);if(rows.length!==1)throw Error('RESERVED_ARTWORK_ISSUANCE_REQUIRED');return rows[0];};
const lines=(rows,account,other)=>rows.length===2&&rows.some(x=>x.account===account&&Number(x.debit_units)===1&&Number(x.credit_units)===0)&&rows.some(x=>x.account===other&&Number(x.debit_units)===0&&Number(x.credit_units)===1);
export async function readReservedArenaIssued(db,e){
 const s=e?.microEdition, id=s?.arenaReservedClaimId,n=Number(/^COPY-BETA-([1-9][0-9]*)$/.exec(e?.copyNumber??'')?.[1]);
 const gift=e?.albumId==='ALBUM-BETA-share_899098'&&e.pricePaidCents===0&&e.purchaseTransactionId==='GIVEAWAY-'+id;
 if(e?.verified!==true||e.source!=='commercial-postgres-readback'||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||
 !uuid.test(id??'')||!Number.isSafeInteger(n)||!/^cs_test_/.test(e.orderNumber??'')||(!gift&&!/^pi_/.test(e.purchaseTransactionId??''))||e.arena)throw Error('RESERVED_ARTWORK_EVIDENCE_REQUIRED');
 const checkout=gift?'arena_reserved_giveaway_checkout':'arena_reserved_claim_checkout';
 const transaction=gift?"'GIVEAWAY-'||h.reservation_id::text":'h.payment_intent';
 const verifiedGift=gift?` AND h.room_id='f5f046fe-8903-4549-8930-ce1543032c37'
  AND h.verified_at IS NOT NULL AND h.verified_at<=h.issued_at AND h.price_cents=0
  AND r.distribution_type='giveaway' AND r.price_cents=0 AND a.album_id=h.album_id`:'';
 const p=await one(db,`SELECT h.room_id,p.album_edition,p.copy_number,p.root_serial,p.release_code,p.character_code,p.rarity_tier,p.state,
  h.album_id,h.owner_ref,h.price_cents,h.stripe_session_id,${transaction} AS transaction_ref,h.registration_id,h.issued_at,r.reserved_pairs,
  a.manifest_id,a.release_type,x.edition_number,x.edition_quantity,x.first_copy_number,x.last_copy_number,x.backside_color
  FROM ajine_private.${checkout} h JOIN ajine_private.arena_paired_reservations p ON (p.id,p.room_id)=(h.reservation_id,h.room_id)
  JOIN public."Arena_Rooms" r ON r.id=p.room_id JOIN public."Edition_Micro" x ON x.id=p.album_edition
  JOIN public."AJINE_Album_Campaigns" a ON a.id=x.album_campaign WHERE h.reservation_id=$1 AND h.issued_at IS NOT NULL AND p.state='issued'${verifiedGift}`,[id]);
 if(p.album_edition!==s.editionId||p.copy_number!==n||p.album_id!==e.albumId||p.owner_ref!==e.registeredOwnerId||
 p.price_cents!==e.pricePaidCents||p.stripe_session_id!==e.orderNumber||p.transaction_ref!==e.purchaseTransactionId||String(p.registration_id)!==String(e.registrationId)||
 p.release_type!=='arena'||p.edition_number!==s.editionNumber||p.edition_quantity!==s.quantity||p.first_copy_number!==s.firstCopy||p.last_copy_number!==s.lastCopy||p.backside_color!==s.backsideColor)throw Error('RESERVED_ARTWORK_ISSUANCE_MISMATCH');
 const matches=p.reserved_pairs?.filter(x=>x.reservationId===id)??[];
 if(matches.length!==1||matches[0].microCopyNumber!==n||matches[0].macroSerial!==p.root_serial||matches[0].macroRarity!==p.rarity_tier||matches[0].macroCharacter!==p.character_code||matches[0].macroRelease!==p.release_code)throw Error('RESERVED_ARTWORK_PAIR_MISMATCH');
 const prefix='arena-room:'+p.room_id+':'+id;
 for(const [action,kind,from,to] of [['reserve','arena_room_reserved','available','reserved'],['claim','arena_room_claimed','reserved','issued']]){
  const ref=prefix+':'+action;
  const j=await one(db,`SELECT j.id FROM public."Micro_Journal" j JOIN public."Micro_Copy_Log" c ON c.album_edition=j.album_edition AND c.event_ref=j.event_ref
   WHERE j.album_edition=$1 AND j.event_ref=$2 AND j.event_type=$3 AND j.quantity=1 AND j.source_reference=$4 AND j.source_channel='arena'
    AND c.copy_number=$5 AND c.event_type=$3 AND c.source_channel='arena'`,[s.editionId,ref+':micro',kind,ref,n]);
  const post=(await db.query('SELECT account,debit_units,credit_units FROM public."Micro_Ledger" WHERE album_edition=$1 AND journal_entry=$2',[s.editionId,j.id])).rows;
  if(!lines(post,to,from))throw Error('RESERVED_ARTWORK_MICRO_LEDGER_MISMATCH');
 }
 const print=(await db.query(`SELECT account_code AS account,debit_units,credit_units,card_serial_id,release_code,character_code,rarity_tier FROM ajine_private.collection1_inventory_journal WHERE event_key=$1 AND event_type='PRINT_CONFIRMED'`,['macro-print:'+prefix+':claim'])).rows;
 if(!lines(print,'PRINTED_CARDS','INVENTORY_ASSET')||!print.every(x=>x.release_code===p.release_code&&x.character_code===p.character_code&&x.rarity_tier===p.rarity_tier)||!print.some(x=>x.account==='INVENTORY_ASSET'&&x.card_serial_id===p.root_serial))throw Error('RESERVED_ARTWORK_MACRO_JOURNAL_MISMATCH');
 return {edition:{...s,copyNumber:n},manifestId:p.manifest_id,microRarity:matches[0].microRarity,root:{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:p.release_code,characterCode:p.character_code,rarityTier:p.rarity_tier,cardSerialId:p.root_serial}};
}
