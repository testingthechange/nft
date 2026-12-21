export async function readGiftEdition(db,r){
 const {rows}=await db.query(`SELECT e.id,e.edition_number,e.edition_quantity,e.first_copy_number,e.last_copy_number,e.backside_color,a.manifest_id
 FROM ajine_private.arena_paired_reservations p
 JOIN ajine_private.arena_reserved_room_terms t ON t.room_id=p.room_id AND t.album_edition=p.album_edition
 JOIN public."Arena_Rooms" room ON room.id=t.room_id
 JOIN ajine_private.arena_reserved_drop_runs d ON d.room_id=p.room_id
 JOIN ajine_private.arena_reserved_drop_awards w ON (w.room_id,w.reservation_id)=(p.room_id,p.id)
 JOIN ajine_private.arena_reserved_room_entries n ON (n.room_id,n.id)=(w.room_id,w.entry_id)
 JOIN public."Edition_Micro" e ON e.id=p.album_edition
 JOIN public."AJINE_Album_Campaigns" a ON a.id=e.album_campaign
 WHERE p.id=$1 AND p.room_id=$2 AND p.copy_number=$3 AND a.album_id=$4 AND n.owner_ref=$5
 AND t.distribution_type='giveaway' AND t.price_cents=0 AND t.entry_capacity=t.offer_quantity
 AND room.distribution_type='giveaway' AND room.price_cents=0 AND room.reservation_request->>'status'='succeeded'
 AND ((p.state='reserved' AND room.state='claim_open') OR p.state='issued')
 AND $6::timestamptz>=d.dropped_at AND $6::timestamptz<t.claim_deadline`,
 [r.reservationId,r.roomId,r.copyNumber,r.albumId,r.ownerRef,r.acceptedAt]);
 if(rows.length!==1||!rows[0].manifest_id)throw Error('GIFT_EDITION_CONFLICT');
 const e=rows[0];
 return {manifestId:e.manifest_id,edition:{editionId:e.id,editionNumber:e.edition_number,quantity:e.edition_quantity,
  firstCopy:e.first_copy_number,lastCopy:e.last_copy_number,backsideColor:e.backside_color,arenaReservedClaimId:r.reservationId}};
}
export async function deliverGift(db,r,registrationId,env){
 const {readVerifiedBetaRegistration}=await import('./pipeline1BetaNftRegistrationEvidence.mjs');
 const {runProjectGiveClaim}=await import('./arenaPairedJournalWriter.mjs');
 const registration=await readVerifiedBetaRegistration({registrationId,env});
 if(String(registration.registrationId)!==registrationId)throw Error('GIFT_REGISTRATION_CONFLICT');
 return runProjectGiveClaim(db,{payment:r,registration});
}
