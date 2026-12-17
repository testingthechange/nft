// Standard does not consult Arena tables. A paid Arena public registration
// was already authorized by readArenaStandardTerms at checkout (public release
// allowed, presale closed, sealed Edition and copy floor). Recheck its durable
// seat-zero identity and exact locked range, not a later Arena drop receipt.
export const standardRegistrationEligibility = `r.arena_slot_number=0 AND
 (SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)='standard'`;

export const arenaStandardRegistrationEligibility = `r.arena_slot_number=0 AND
 r.micro_edition_snapshot IS NOT NULL AND EXISTS (
 SELECT 1 FROM public.ajine_album_arena_ledger l
 JOIN LATERAL (SELECT p.release_type,p."publishId" AS manifest_id FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1) m ON true
 WHERE l.album_id='ALBUM-BETA-'||r.share_id AND m.release_type='arena' AND m.manifest_id=l.manifest_id
 AND l.closed=true AND l.closed_at IS NOT NULL AND l.closed_at<=r.registered_at
 AND l.capacity=l.ceiling AND l.ceiling>0
 AND r.micro_edition_snapshot=l.micro_edition_snapshot
 AND CASE WHEN
  jsonb_typeof(l.micro_edition_snapshot)='object'
  AND jsonb_typeof(l.micro_edition_snapshot->'firstCopy')='number'
  AND jsonb_typeof(l.micro_edition_snapshot->'lastCopy')='number'
  AND jsonb_typeof(l.micro_edition_snapshot->'quantity')='number'
  AND l.micro_edition_snapshot->>'firstCopy' ~ '^[1-9][0-9]{0,15}$'
  AND l.micro_edition_snapshot->>'lastCopy' ~ '^[1-9][0-9]{0,15}$'
  AND l.micro_edition_snapshot->>'quantity' ~ '^[1-9][0-9]{0,15}$'
 THEN
  (l.micro_edition_snapshot->>'lastCopy')::numeric<=9007199254740991
  AND (l.micro_edition_snapshot->>'lastCopy')::numeric-(l.micro_edition_snapshot->>'firstCopy')::numeric+1=(l.micro_edition_snapshot->>'quantity')::numeric
  AND r.copy_number::numeric>=(l.micro_edition_snapshot->>'firstCopy')::numeric+l.ceiling
  AND r.copy_number::numeric<=(l.micro_edition_snapshot->>'lastCopy')::numeric
 ELSE false END
 )`;

// Read exact current manifest and slot before touching any Arena table.
// Registration ID alone is accepted for the existing mint preflight; callers
// that know the share or manifest can additionally bind those identities.
export async function readStandardRegistrationEligibility(db,{shareId,registrationId,manifestId}={}){
 if(!/^[1-9][0-9]*$/.test(registrationId??'')||
    (shareId!==undefined&&!/^share_[0-9]+$/.test(shareId??''))||
    (manifestId!==undefined&&(typeof manifestId!=='string'||!manifestId.trim())))return false;
 const args=[registrationId];
 const filters=['r.id::text=$1','r.arena_slot_number=0'];
 if(shareId!==undefined){args.push(shareId);filters.push('r.share_id=$'+args.length);}
 if(manifestId!==undefined){args.push(manifestId);filters.push('(SELECT p."publishId" FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)=$'+args.length);}
 const where=filters.join(' AND ');
 const rows=(await db.query(`SELECT r.id,(SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1) AS release_type FROM public.ajine_sandbox_registrations r WHERE ${where}`,args)).rows;
 if(rows.length!==1)return false;
 if(rows[0].release_type==='standard')return true;
 if(rows[0].release_type!=='arena')return false;
 const eligible=(await db.query(`SELECT r.id FROM public.ajine_sandbox_registrations r WHERE ${where} AND ${arenaStandardRegistrationEligibility}`,args)).rows;
 return eligible.length===1;
}

// Ordinary candidates must survive even if the Arena ledger read is held.
// The caller rolls back its source read-only transaction before processing.
export async function readStandardMintCandidates(db,minimumRegistrationId){
 const select=`SELECT r.id::text AS id, (r.micro_edition_snapshot IS NOT NULL) AS edition_v2 FROM public.ajine_sandbox_registrations r WHERE r.id >= $1 AND `;
 const args=[minimumRegistrationId];
 const ordinary=(await db.query(select+standardRegistrationEligibility+' ORDER BY r.id',args)).rows;
 let arena=[],arenaError=null;
 try{arena=(await db.query(select+arenaStandardRegistrationEligibility+' ORDER BY r.id',args)).rows;}
 catch(error){arenaError=/^[0-9A-Z]{5}$/.test(String(error?.code??''))?error.code:'ARENA_STANDARD_ADMISSION_UNAVAILABLE';}
 const rows=[...ordinary,...arena].sort((a,b)=>BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0);
 return {rows,arenaError};
}
