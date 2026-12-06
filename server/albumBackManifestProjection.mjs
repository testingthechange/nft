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
  const duration=Number(t.duration);
  if(!name||!Number.isFinite(duration)||duration<=0||duration>86400)throw Error('ALBUM_TRACK_METADATA_MISSING');
  // Never infer featured guests from generic performer credits.
  // Explicit featuredArtists mapping must be verified before live generation.
  const guests=t.featuredArtists;
  if(!Array.isArray(guests)||guests.some(g=>!str(g)))throw Error('FEATURED_ARTISTS_MAPPING_UNVERIFIED');
  return {version:'album',title:name,durationSeconds:Math.round(duration),featuredArtists:guests.map(str)};
 });
 return {albumId,manifestId:record.publishId,title,artist,releaseDate:first(obj(album.meta).releaseDate,obj(nested.meta).releaseDate,record.releaseDate)??null,tracks:normalized};
}
export async function readAlbumBackManifest(board,{fetcher=fetch}={}){
 if(board?.mode!=='verified_projection'||board.groups?.registration?.albumId?.status!=='ready')throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const share=/^ALBUM-BETA-(share_[0-9]+)$/.exec(board.groups.registration.albumId.value)?.[1];
 if(!share)throw Error('UNSUPPORTED_ALBUM_ID');
 const response=await fetcher('https://smartb5ajine.onrender.com/api/manifests/'+encodeURIComponent(share),{redirect:'error',headers:{Accept:'application/json'},signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('PUBLISHED_MANIFEST_HTTP_'+response.status);
 return projectAlbumBackManifest(board,await response.json());
}
