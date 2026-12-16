// Edition Micro: configuration only. No inventory, manifest, or mint changes.
import {pathToFileURL} from 'node:url';

const collection = 'Edition_Micro';
const campaigns = 'AJINE_Album_Campaigns';
const betaId = 'ALBUM-BETA-share_475784';
const fieldsPath = '/fields/' + collection;
const itemsPath = '/items/' + collection;
const fields = [
  {field:'album_campaign',type:'integer',meta:{interface:'select-dropdown-m2o',special:['m2o'],options:{template:'{{album_title}} ({{album_id}})'},required:true,note:'Select the existing album; its manifest identity is not modified.'}},
  {field:'edition_number',type:'integer',meta:{interface:'input',required:true}},
  {field:'edition_quantity',type:'integer',meta:{interface:'input',required:true}},
  {field:'first_copy_number',type:'integer',meta:{interface:'input',required:true}},
  {field:'last_copy_number',type:'integer',meta:{interface:'input',required:true}},
  {field:'backside_color',type:'string',meta:{interface:'select-color',required:true}}
].map((f,i)=>({...f,schema:{is_nullable:true},meta:{...f.meta,hidden:false,readonly:false,sort:i+1}}));

export async function installEditionMicro(api,{apply=false}={}){
  const campaignRows=await api('/items/'+campaigns+'?filter[album_id][_eq]='+encodeURIComponent(betaId)+'&fields=id,album_id,album_title&limit=2');
  if(campaignRows.length!==1 || campaignRows[0].album_title!=='Beta Max' || !Number.isSafeInteger(campaignRows[0].id))throw Error('BETA_MAX_IDENTITY_NOT_VERIFIED');
  const desired={album_campaign:campaignRows[0].id,edition_number:1,edition_quantity:20000,first_copy_number:1,last_copy_number:20000,backside_color:'#E5E7EB'};
  const existing=await api(fieldsPath);
  for(const spec of fields){
    const old=existing.find(f=>f.field===spec.field);
    if(old && (old.type!==spec.type || old.meta?.hidden===true || old.meta?.readonly===true))throw Error('FIELD_CONFLICT:'+spec.field);
  }
  const missing=fields.filter(f=>!existing.some(x=>x.field===f.field));
  const relations=await api('/relations');
  const links=relations.filter(r=>r.collection===collection&&r.field==='album_campaign');
  if(links.length>1||links.some(r=>r.related_collection!==campaigns))throw Error('ALBUM_RELATION_CONFLICT');
  const readRows=()=>api(itemsPath+'?limit=2');
  const classify=(rows)=>{
    if(!Array.isArray(rows)||rows.length>1)throw Error('EXISTING_EDITION_ROWS_REQUIRE_REVIEW');
    if(!rows.length)return 'create';
    if(Object.entries(desired).every(([key,value])=>rows[0][key]===value))return 'verified';
    if(Object.keys(desired).every(key=>rows[0][key]==null))return 'fill';
    throw Error('EXISTING_EDITION_DATA_REQUIRE_REVIEW');
  };
  const rows=await readRows();
  const action=classify(rows);
  if(!apply)return {apply,missing:missing.map(x=>x.field),relationMissing:!links.length,action,desired,inventoryChanged:false};
  for(const field of missing)await api(fieldsPath,'POST',field);
  if(!links.length)await api('/relations','POST',{collection,field:'album_campaign',related_collection:campaigns,schema:{on_delete:'RESTRICT'}});
  const verifiedFields=await api(fieldsPath);
  if(fields.some(f=>!verifiedFields.some(v=>v.field===f.field&&v.type===f.type&&v.meta?.hidden===false)))throw Error('FIELD_READBACK_FAILED');
  const verifiedRelations=await api('/relations');
  if(!verifiedRelations.some(r=>r.collection===collection&&r.field==='album_campaign'&&r.related_collection===campaigns))throw Error('RELATION_READBACK_FAILED');
  const latest=await readRows();
  const next=classify(latest);
  if(next!==action||(action==='fill'&&latest[0].id!==rows[0].id))throw Error('EDITION_CHANGED_DURING_INSTALL');
  if(action==='fill')await api(itemsPath+'/'+encodeURIComponent(latest[0].id),'PATCH',desired);
  if(action==='create')await api(itemsPath,'POST',desired);
  if(classify(await readRows())!=='verified')throw Error('EDITION_READBACK_FAILED');
  return {apply:true,verified:true,albumId:betaId,...desired,inventoryChanged:false,manifestChanged:false,mysteryChanged:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const apply=process.argv.includes('--apply');
  if(apply&&process.env.AJINE_CONFIRM_EDITION_MICRO!=='YES')throw Error('AJINE_CONFIRM_EDITION_MICRO=YES required');
  const token=process.env.AJINE_DIRECTUS_TOKEN;
  if(!token)throw Error('AJINE_DIRECTUS_TOKEN required');
  const api=async(path,method='GET',body)=>{
    const response=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
    if(!response.ok)throw Error(method+' '+path+' HTTP '+response.status);
    return response.status===204?null:(await response.json()).data;
  };
  console.log(JSON.stringify(await installEditionMicro(api,{apply}),null,2));
}
