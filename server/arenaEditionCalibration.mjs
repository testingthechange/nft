// Read-only Edition Micro declaration. This does not allocate or move inventory.
const positive=n=>Number.isSafeInteger(n)&&n>0;
export function calibrateArenaEdition(c,rows){
 const {id,first_copy_number:first,last_copy_number:last,campaign_ceiling:ceiling,current_pool_size:capacity}=c??{};
 if(![id,first,last,ceiling,capacity].every(positive)||capacity>ceiling||last-first+1!==ceiling||!Array.isArray(rows)||rows.length>=100)return null;
 // Reject malformed, duplicate, overlapping or foreign edition configuration.
 if(rows.some(e=>e.album_campaign!==id||![e.id,e.edition_number,e.edition_quantity,e.first_copy_number,e.last_copy_number].every(positive)||e.last_copy_number-e.first_copy_number+1!==e.edition_quantity||!/^#[0-9a-f]{6}$/i.test(e.backside_color??'')))return null;
 if(new Set(rows.map(e=>e.id)).size!==rows.length||new Set(rows.map(e=>e.edition_number)).size!==rows.length)return null;
 const ordered=[...rows].sort((a,b)=>a.first_copy_number-b.first_copy_number);
 if(ordered.some((e,i)=>i>0&&ordered[i-1].last_copy_number>=e.first_copy_number))return null;
 const matching=ordered.filter(e=>first>=e.first_copy_number&&last<=e.last_copy_number);
 if(matching.length!==1)return null;
 const e=matching[0];
 return Object.freeze({editionId:e.id,editionNumber:e.edition_number,quantity:e.edition_quantity,firstCopy:e.first_copy_number,lastCopy:e.last_copy_number,backsideColor:e.backside_color});
}
export async function readArenaEdition(c,{token,fetcher=fetch}={}){
 if(!positive(c?.id)||!token)throw Error('ARENA_EDITION_READ_REQUIRED');
 const url=new URL('/items/Edition_Micro','https://directus-on-nft.onrender.com');
 url.search=new URLSearchParams({'filter[album_campaign][_eq]':String(c.id),fields:'id,album_campaign,edition_number,edition_quantity,first_copy_number,last_copy_number,backside_color',limit:'100'});
 const r=await fetcher(url.href,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('ARENA_EDITION_HTTP_'+r.status);
 return calibrateArenaEdition(c,(await r.json()).data);
}
