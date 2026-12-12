// Stage 7A: seed draft rarity targets only; never approve or activate.
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
const url='https://directus-on-nft.onrender.com/items/AJINE_Global_Rarity_Configuration';
const apply=process.argv.includes('--apply');
const reference=20000000;
const allocations=[['MegaGrail','Mega Grail',1],['UltraGrail','Ultra Grail',20],['Grail','Grail',200],['Legendary','Legendary',2000],['UltraRare','Ultra Rare',20000],['Rare','Rare',200000],['Uncommon','Uncommon',2000000],['Common','Common',17777779]];
if(allocations.reduce((s,r)=>s+r[2],0)!==reference)throw Error('ALLOCATION_TOTAL_MISMATCH');
const rows=allocations.map(([tier_code,tier_name,count],i)=>({
  tier_code,tier_name,target_probability:(count/reference).toFixed(8),
  reference_universe:reference,sort:i+1,status:'draft'
}));
async function api(method='GET',body){
  const res=await fetch(url+(method==='GET'?'?limit=100&fields=tier_code,tier_name,target_probability,reference_universe,sort,status':''),{
    method,redirect:'error',signal:AbortSignal.timeout(20000),
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    ...(body?{body:JSON.stringify(body)}:{})
  });
  if(!res.ok)throw Error('RARITY_TARGETS_HTTP_'+res.status);
  return (await res.json()).data;
}
function missing(existing){
  if(!Array.isArray(existing))throw Error('INVALID_EXISTING_TARGETS');
  const seen=new Set();
  for(const row of existing){
    const expected=rows.find(r=>r.tier_code===row.tier_code);
    if(!expected||seen.has(row.tier_code)||Object.keys(expected).some(k=>row[k]!==expected[k]))
      throw Error('EXISTING_CONFIGURATION_CONFLICT_NO_OVERWRITE');
    seen.add(row.tier_code);
  }
  return rows.filter(r=>!seen.has(r.tier_code));
}
const pending=missing(await api());
console.log(JSON.stringify({apply,referenceUniverse:reference,targets:rows,missing:pending.length,distributionActive:false},null,2));
if(apply){
  if(process.env.AJINE_CONFIRM_RARITY_DRAFT_SEED!=='YES')throw Error('CONFIRM_RARITY_DRAFT_SEED_REQUIRED');
  if(pending.length)await api('POST',pending);
  if(missing(await api()).length)throw Error('DRAFT_TARGET_READBACK_FAILED');
  console.log('PASS: Eight draft rarity targets verified; distribution disabled');
}
