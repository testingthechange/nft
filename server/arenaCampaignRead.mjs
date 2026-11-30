// Read-only campaign projection. Never exposes Directus credentials or private records.
export async function readArenaCampaign({baseUrl,token,fetcher=fetch}) {
 if(!token) throw Error('campaign_unavailable');
 const fields='id,campaign_name,collection_name,artwork,release_at,release_mode,current_pool_size,campaign_ceiling,initial_pool_size,expansion_increment,edition_locked,final_edition_size,status';
 const url=new URL('/items/AJINE_Campaigns',baseUrl);
 url.search=new URLSearchParams({fields,'filter[status][_eq]':'published',limit:'2'});
 const response=await fetcher(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(7000)});
 if(!response.ok) throw Error('campaign_unavailable');
 const {data}=await response.json();
 if(!Array.isArray(data)||data.length!==1) throw Error('campaign_unavailable');
 const c=data[0];
 if(c.status!=='published'||!Number.isSafeInteger(c.current_pool_size)||c.current_pool_size<1||!Number.isSafeInteger(c.campaign_ceiling)||c.campaign_ceiling<c.current_pool_size) throw Error('campaign_invalid');
 const mode=c.release_mode??(c.release_at?"scheduled":"manual");
 if(!["manual","scheduled"].includes(mode))throw Error("campaign_invalid");
 if(mode==="scheduled"&&(typeof c.release_at!=="string"||!/(Z|[+-][0-9]{2}:[0-9]{2})$/.test(c.release_at)||!Number.isFinite(Date.parse(c.release_at))))throw Error("campaign_invalid");
 return {release_mode:mode,id:c.id,campaign_name:c.campaign_name,collection_name:c.collection_name,artwork:c.artwork,release_at:mode==='scheduled'?new Date(c.release_at).toISOString():null,current_pool_size:c.current_pool_size,campaign_ceiling:c.campaign_ceiling,initial_pool_size:c.initial_pool_size,expansion_increment:c.expansion_increment,edition_locked:c.edition_locked,final_edition_size:c.final_edition_size};
}
