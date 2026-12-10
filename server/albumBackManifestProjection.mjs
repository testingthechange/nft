import pg from 'pg';
// Read-only artwork adapter. No duplicate registration, manifest storage or execution.
const obj=v=>{if(typeof v==='string'){try{v=JSON.parse(v)}catch{return {}}}return v&&typeof v==='object'&&!Array.isArray(v)?v:{}};
const arr=v=>{if(typeof v==='string'){try{v=JSON.parse(v)}catch{return []}}return Array.isArray(v)?v:[]};
const str=v=>typeof v==='string'&&v.trim()?v.trim():null;
const first=(...v)=>v.map(str).find(Boolean);
export function projectAlbumBackManifest(board,payload){
 if(board?.mode!=='verified_projection'||board.groups?.registration?.albumId?.status!=='ready')throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const albumId=board.groups.registration.albumId.value;
 const share=/^ALBUM-BETA-(share_[0-9]+)$/.exec(albumId)?.[1];
 if(!share)throw Error('UNSUPPORTED_ALBUM_ID');
 const record=obj(payload?.data?.shareId?payload.data:payload);
 if(record.shareId!==share||!str(record.publishId)||!str(record.publishedAt))throw Error('MANIFEST_IDENTITY_MISMATCH');
 const album=obj(record.album),nested=obj(obj(record.manifest_json||record.manifestJson||record.manifest).album);
 const playlist=arr(album.playlist).length?arr(album.playlist):arr(nested.playlist);
 if(!playlist.length)throw Error('ALBUM_PLAYLIST_MISSING');
 const tracks=arr(record.tracks);
 const title=first(obj(album.meta).albumTitle,album.title,obj(nested.meta).albumTitle,nested.title,record.albumTitle,record.title);
 const artist=first(obj(album.meta).artistName,album.artist,obj(nested.meta).artistName,nested.artist,record.artistName,record.artist);
 if(!title||!artist)throw Error('ALBUM_METADATA_MISSING');
 const seen=new Set();
 const normalized=playlist.map(p=>{
  const slot=Number(p.slot);
  if(!Number.isSafeInteger(slot)||slot<1||seen.has(slot))throw Error('INVALID_PLAYLIST_SLOT');
  seen.add(slot);
  const candidates=tracks.filter(t=>Number(t.slot??t.trackNumber)===slot);
  if(candidates.length!==1)throw Error('ALBUM_TRACK_AMBIGUOUS');
  const t=candidates[0];
  if(t.version&&t.version!=='album')throw Error('NON_ALBUM_TRACK');
  const name=first(p.title,t.title);
  const duration=Number(t.durationSeconds??t.duration);
  if(!name||!Number.isFinite(duration)||duration<=0||duration>86400)throw Error('ALBUM_TRACK_METADATA_MISSING');
  // Never infer featured guests from generic performer credits.
  // Explicit featuredArtists mapping must be verified before live generation.
  const guests=typeof t.featuredArtist==='string' ? (str(t.featuredArtist)?[str(t.featuredArtist)]:[]) : t.featuredArtists;
  if(!Array.isArray(guests)||guests.some(g=>!str(g)))throw Error('FEATURED_ARTISTS_MAPPING_UNVERIFIED');
  return {version:'album',title:name,durationSeconds:Math.round(duration),featuredArtists:guests.map(str)};
 });
 return {albumId,manifestId:record.publishId,title,artist,releaseDate:first(obj(album.meta).releaseDate,obj(nested.meta).releaseDate,record.releaseDate,record.releaseDate_)??null,tracks:normalized};
}
// A held publication is eligible only for its exact, completed paid Arena assignment.
export async function verifyArenaArtworkPublication(board,manifestId,{env=process.env}={}){
 const id=board.identity?.registrationId;
 const albumId=board.identity?.albumId;
 const copy=/^COPY-BETA-([1-9][0-9]*)$/.exec(board.identity?.copyNumber??'')?.[1];
 if(!/^[1-9][0-9]*$/.test(id??'')||!copy||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)return false;
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 try{
  await db.connect();await db.query('BEGIN READ ONLY');
  if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
  const {rows}=await db.query(`SELECT r.id FROM public.ajine_sandbox_registrations r
 JOIN public.ajine_album_arena_ledger l ON l.album_id='ALBUM-BETA-'||r.share_id
 JOIN public.ajine_album_arena_drop_allocations d ON d.album_id=l.album_id AND d.manifest_id=l.manifest_id
 JOIN public.ajine_album_arena_orders o ON o.album_id=l.album_id AND o.stripe_session_id=r.stripe_session_id AND o.customer_id=r.clerk_user_id
 JOIN public.ajine_album_arena_slots s ON s.order_id=o.order_id AND s.album_id=o.album_id AND s.customer_id=o.customer_id AND s.slot_number=r.arena_slot_number
 CROSS JOIN LATERAL jsonb_array_elements(d.assignments) a
 WHERE r.id=$1 AND l.album_id=$2 AND l.manifest_id=$3 AND r.copy_number=$4
 AND r.arena_slot_number>0 AND r.arena_gathering_inspected_at IS NOT NULL AND l.reservations_frozen_at IS NOT NULL AND d.gathering_inspected_at IS NOT NULL
 AND o.status='paid' AND s.active AND a->>'paid'='true' AND a->>'orderId'=o.order_id::text AND a->>'slotNumber'=s.slot_number::text AND a->>'copyNumber'=r.copy_number::text`,[id,albumId,manifestId,copy]);
  await db.query('ROLLBACK');return rows.length===1;
 }finally{await db.end().catch(()=>{});}
}
export async function readAlbumBackManifest(board,{fetcher=fetch,verifyArena=verifyArenaArtworkPublication}={}){
 if(board?.mode!=='verified_projection'||board.groups?.registration?.albumId?.status!=='ready')throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const share=/^ALBUM-BETA-(share_[0-9]+)$/.exec(board.groups.registration.albumId.value)?.[1];
 if(!share)throw Error('UNSUPPORTED_ALBUM_ID');
 const url=new URL('https://directus-otul.onrender.com/items/player_manifests');
 url.searchParams.set('filter[_or][0][share_id][_eq]',share);
 url.searchParams.set('filter[_or][1][shareId][_eq]',share);
 url.searchParams.set('limit','50');
 url.searchParams.set('fields','share_id,shareId,publishId,publishedAt,albumTitle,artistName,releaseDate_,manifestUrl,tracks,status_');
 let response;try{response=await fetcher(url.href,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});}catch(e){throw new Error('COMMERCIAL_MANIFEST_FETCH_FAILED: '+(e?.name||'network_error'),{cause:e});}
 if(!response.ok)throw Error('COMMERCIAL_MANIFEST_HTTP_'+response.status);
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length>=50)throw Error('MANIFEST_CANDIDATES_UNVERIFIED');
 const candidates=rows.filter(r=>(r.shareId||r.share_id)===share&&str(r.publishId)&&Number.isFinite(Date.parse(r.publishedAt))&&arr(r.tracks).length).sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
 if(!candidates.length)throw Error('PUBLISHED_MANIFEST_MISSING');
 if(candidates.length>1&&Date.parse(candidates[0].publishedAt)===Date.parse(candidates[1].publishedAt))throw Error('AMBIGUOUS_PUBLICATION');
 const row=candidates[0];
 if(row.status_!=='live' && !(row.status_==='holding' && await verifyArena(board,row.publishId)===true))throw Error('MANIFEST_NOT_LIVE');
 const expected='https://smartb5ajine.onrender.com/api/manifests/'+share;
 if(row.manifestUrl!==expected)throw Error('MANIFEST_URL_MISMATCH');
 let linkedResponse;try{linkedResponse=await fetcher(expected,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});}catch(e){throw new Error('LINKED_MANIFEST_FETCH_FAILED: '+(e?.name||'network_error'),{cause:e});}
 if(!linkedResponse.ok)throw Error('LINKED_MANIFEST_HTTP_'+linkedResponse.status);
 const raw=await linkedResponse.json();
 const linked=obj(raw.data??raw);
 if(linked.shareId!==share||linked.publishId!==row.publishId)throw Error('LINKED_PUBLICATION_MISMATCH');
 const album=obj(linked.album);
 if(!arr(album.playlist).length)throw Error('ALBUM_PLAYLIST_MISSING');
 return projectAlbumBackManifest(board,{...row,shareId:share,album});
}
