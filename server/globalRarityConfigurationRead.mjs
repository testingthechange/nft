// Stage 6A: read-only NFT Directus configuration projection.
// Does not activate distribution. Only fully approved targets can be used.
const ORIGIN='https://directus-on-nft.onrender.com';
const COLLECTION='AJINE_Global_Rarity_Configuration';

export function validateGlobalRarityConfiguration(rows){
  if(!Array.isArray(rows))throw Error('INVALID_RARITY_CONFIGURATION_ROWS');
  const seen=new Set();
  const tiers=Object.create(null);
  const normalized=[];
  for(const row of rows){
    if(!row || typeof row!=='object')throw Error('INVALID_RARITY_CONFIGURATION_ROW');
    const {tier_code,tier_name,target_probability,reference_universe,status,sort}=row;
    if(typeof tier_code!=='string'|| !/^[A-Za-z][A-Za-z0-9_-]*$/.test(tier_code)||seen.has(tier_code))
      throw Error('INVALID_OR_DUPLICATE_RARITY_TIER_CODE');
    seen.add(tier_code);
    if(typeof tier_name!=='string'||!tier_name.trim())throw Error('INVALID_RARITY_TIER_NAME');
    if(reference_universe!==20000000)throw Error('RARITY_REFERENCE_MUST_BE_20000000');
    if(!['draft','approved','retired'].includes(status))throw Error('INVALID_RARITY_STATUS');
    if(sort!==null&&sort!==undefined&&!Number.isInteger(sort))throw Error('INVALID_RARITY_SORT');
    if(target_probability!==null&&target_probability!==undefined&&target_probability!==''){
      if(typeof target_probability!=='string'||
        !/^(?:0(?:\.[0-9]+)?|1(?:\.0+)?)$/.test(target_probability))
        throw Error('INVALID_RARITY_PROBABILITY');
    }
    if(status==='approved'){
      if(!target_probability || typeof target_probability!=='string')
        throw Error('APPROVED_RARITY_TARGET_REQUIRED');
      const value=Number(target_probability);
      if(!Number.isFinite(value)||value<0||value>1)throw Error('INVALID_RARITY_PROBABILITY');
      tiers[tier_code]=value;
    }
    normalized.push({
      tierCode:tier_code,tierName:tier_name,status,sort:sort??null,
      targetProbability:target_probability??null
    });
  }
  const approved=normalized.filter(r=>r.status==='approved');
  const total=Object.values(tiers).reduce((n,v)=>n+v,0);
  const ready=approved.length>0&&approved.length===normalized.length&&Math.abs(total-1)<=1e-12;
  return {
    schemaVersion:'mystery.rarity.configuration.v1',
    source:COLLECTION,
    referenceUniverse:20000000,
    configurationReady:ready,
    distributionActive:false,
    tiers:normalized,
    // Do not emit incomplete targets as safe-to-use configuration.
    approvedTargets:ready?tiers:null
  };
}

export async function readGlobalRarityConfiguration({
  token=process.env.AJINE_DIRECTUS_TOKEN,
  fetcher=fetch
}={}){
  if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
  const url=new URL(ORIGIN+'/items/'+COLLECTION);
  url.searchParams.set('fields','tier_code,tier_name,target_probability,reference_universe,status,sort');
  url.searchParams.set('sort','sort,tier_code');
  url.searchParams.set('limit','100');
  const rows=[];
  for(let offset=0; ; offset+=100){
    url.searchParams.set('offset',String(offset));
    const res=await fetcher(url,{
      method:'GET',redirect:'error',signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+token}
    });
    if(!res.ok)throw Error('RARITY_CONFIGURATION_READ_FAILED '+res.status);
    const data=(await res.json()).data;
    if(!Array.isArray(data))throw Error('INVALID_RARITY_CONFIGURATION_RESPONSE');
    rows.push(...data);
    if(data.length<100)break;
    if(offset>1000000)throw Error('RARITY_CONFIGURATION_PAGINATION_LIMIT');
  }
  return JSON.stringify(validateGlobalRarityConfiguration(rows));
}
