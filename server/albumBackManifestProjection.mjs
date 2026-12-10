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
// NFT publication reference is authoritative when present; legacy Standard albums retain their existing reader.
export async function readAlbumBackManifest(board,{fetcher=fetch,env=process.env}={}){
 if(board?.mode!=='verified_projection'||board.groups?.registration?.albumId?.status!=='ready')throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const albumId=board.groups.registration.albumId.value;
 const share=/^ALBUM-BETA-(share_[0-9]+)$/.exec(albumId)?.[1];
 if(!share)throw Error('UNSUPPORTED_ALBUM_ID');
 const expected='https://smartb5ajine.onrender.com/api/manifests/'+share;
 if(!env.AJINE_DIRECTUS_ADMIN_TOKEN)throw Error('ARTWORK_TOKEN_REQUIRED');
 const url=new URL('https://directus-on-nft.onrender.com/items/AJINE_Album_Campaigns');
 url.searchParams.set('filter[album_id][_eq]',albumId);
 url.searchParams.set('fields','album_id,manifest_id,manifest_url,latest_manifest_id,latest_manifest_url');
 url.searchParams.set('limit','2');
 const response=await fetcher(url.href,{redirect:'error',headers:{Accept:'application/json',Authorization:'Bearer '+env.AJINE_DIRECTUS_ADMIN_TOKEN},signal:AbortSignal.timeout(30000)});
 if(!response.ok)throw Error('NFT_PUBLICATION_HTTP_'+response.status);
 const rows=(await response.json()).data;
 if(!Array.isArray(rows)||rows.length>1)throw Error('NFT_PUBLICATION_AMBIGUOUS');
 if(!rows.length)return readLegacyAlbumBackManifest(board,{fetcher});
 const row=rows[0];
 if(row.album_id!==albumId||!str(row.manifest_id)||row.latest_manifest_id!==row.manifest_id||row.manifest_url!==expected||row.latest_manifest_url!==expected)throw Error('NFT_PUBLICATION_MISMATCH');
 const linkedResponse=await fetcher(expected,{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(30000)});
 if(!linkedResponse.ok)throw Error('LINKED_MANIFEST_HTTP_'+linkedResponse.status);
 const raw=await linkedResponse.json();
 const linked=obj(raw.data??raw);
 if(linked.shareId!==share||linked.publishId!==row.manifest_id)throw Error('LINKED_PUBLICATION_MISMATCH');
 return projectAlbumBackManifest(board,linked);
}
async function readLegacyAlbumBackManifest(board,{fetcher=fetch}={}){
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
 if(row.status_!=='live')throw Error('MANIFEST_NOT_LIVE');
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
