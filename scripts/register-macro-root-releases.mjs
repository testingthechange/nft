import {readMasterCollections} from '../server/masterCollectionsRead.mjs';
import {readMasterCharacters} from '../server/masterCharactersRead.mjs';
import {readMasterReleases} from '../server/masterReleasesRead.mjs';
import {buildMacroBetaNumberedMapping} from '../server/macroBetaNumberedMapping.mjs';
const rootId='4bbbd3d5-1a0e-4f50-8b08-cae394dcb6cd';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_ROOT_RELEASES!=='YES')throw Error('CONFIRMATION_REQUIRED');
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
async function post(collection,body){
 const res=await fetch('https://directus-on-nft.onrender.com/items/'+collection,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body)});
 if(!res.ok)throw Error('MASTER_WRITE_FAILED '+collection+' '+res.status);
 return (await res.json()).data;
}
const chars=async()=>JSON.parse(await readMasterCharacters()).characters;
const releases=async()=>JSON.parse(await readMasterReleases()).releases;
const root=JSON.parse(await readMasterCollections()).collections.find(c=>c.id===rootId);
if(!root||root.collection_code!=='STREET-PHARAOHS'||root.status!=='draft'||root.distribution_enabled!==false)throw Error('ROOT_STATE_MISMATCH');
let h=await chars();
if(h.some(c=>c.master_collection!==rootId||c.status!=='draft'))throw Error('CHARACTER_STATE_MISMATCH');
const plan=buildMacroBetaNumberedMapping(h.filter(c=>c.character_code!=='AJINE-13'));
if(plan.plannedSupply!==40000000)throw Error('SUPPLY_MISMATCH');
let ultimate=h.find(c=>c.character_code==='AJINE-13');
if(ultimate&&ultimate.character_name!=='Character 13')throw Error('ULTIMATE_IDENTITY_CONFLICT');
function expected(s){
 const character=h.find(c=>c.character_code===s.characterCode);
 return {release_code:s.releaseCode,release_name:s.name,character:character?.id??null,release_type:'original',rarity_tier:s.rarity,lifetime_max_supply:s.capacity,distribution_weight:0,album_scope:'all',status:'draft',distribution_enabled:false};
}
function reconcile(rows){
 for(const row of rows){
 const slot=plan.slots.find(s=>s.releaseCode===row.release_code);
 if(!slot||!Object.entries(expected(slot)).every(([k,v])=>row[k]===v))throw Error('EXISTING_RELEASE_CONFLICT '+row.release_code);
 }
}
let rows=await releases();
reconcile(rows);
if(apply){
 if(!ultimate){
 await post('AJINE_Characters',{character_code:'AJINE-13',character_name:'Character 13',master_collection:rootId,status:'draft',rarity_tier:'Ultimate',edition_limit:1,print_weight:0});
 h=await chars();
 ultimate=h.find(c=>c.character_code==='AJINE-13');
 if(!ultimate||ultimate.master_collection!==rootId||ultimate.status!=='draft'||ultimate.character_name!=='Character 13')throw Error('ULTIMATE_READBACK_FAILED');
 }
 const missing=plan.slots.filter(s=>!rows.some(r=>r.release_code===s.releaseCode)).map(expected);
 if(missing.some(r=>!r.character))throw Error('MISSING_CHARACTER_ID');
 if(missing.length)await post('AJINE_Master_Releases',missing);
 rows=await releases();
 reconcile(rows);
 if(rows.length!==13||rows.reduce((n,r)=>n+r.lifetime_max_supply,0)!==40000000)throw Error('RELEASE_READBACK_FAILED');
}
console.log(JSON.stringify({apply,ultimateRegistered:!!ultimate,registeredReleases:rows.length,plannedSupply:plan.plannedSupply,registered:apply&&rows.length===13,inventoryChanged:false,distributionActive:false,slots:plan.slots.map(s=>({...expected(s),id:rows.find(r=>r.release_code===s.releaseCode)?.id??null}))}));
