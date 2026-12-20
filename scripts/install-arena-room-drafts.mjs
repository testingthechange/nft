import {pathToFileURL} from 'node:url';
const collection='Arena_Rooms',edition='Edition_Micro';
const reservationFields=new Set(['entry_capacity','price_cents','claim_deadline','micro_selection','macro_selection','reserved_pairs','offer_lines','reservation_summary','reservation_request']);
const mk=(field,type,meta={},schema={})=>({field,type,schema:{is_nullable:false,...schema},meta:{interface:'input',required:true,hidden:false,readonly:false,...meta}});
const fields=[
 mk('room_number','string',{note:'Unique room identifier; independent of participant seats.'},{is_unique:true}),
 mk('album_edition','integer',{interface:'select-dropdown-m2o',special:['m2o'],options:{template:'{{album_campaign.album_title}} — Edition {{edition_number}} ({{edition_quantity}} copies)'},note:'Existing Micro edition; do not create a second edition.'}),
 mk('offer_quantity','integer',{note:'Number of products offered, NOT number of entrants. Each product requests one Micro copy and one Macro mystery card.'}),
 mk('distribution_type','string',{interface:'select-dropdown',options:{choices:[{text:'Free giveaway',value:'giveaway'},{text:'Purchase opportunity',value:'purchase_offer'}]}}),
 mk('drop_at','timestamp',{interface:'datetime'}),
 mk('state','string',{readonly:true,note:'Draft only. No inventory can be reserved or distributed by saving this form.'},{default_value:'draft'})
].map((f,i)=>({...f,meta:{...f.meta,sort:i+1}}));
const note='Draft room controls only. Offer quantity requests equal Micro/Macro quantities; saving this form does not reserve inventory, open entry, post journals or mint.';
export async function installArenaRoomDrafts(api,{apply=false}={}){
 const collections=await api('/collections');
 if(!collections.some(c=>c.collection===edition)||!collections.some(c=>c.collection==='Micro_Inventory'))throw Error('ARENA_ROOM_EXISTING_MICRO_SCHEMA_REQUIRED');
 const ef=await api('/fields/'+edition),mf=await api('/fields/Micro_Inventory');
 if(!['album_campaign','edition_quantity','edition_number'].every(k=>ef.some(f=>f.field===k))||!['album_edition','edition_quantity','available_copies','reserved_copies','issued_copies','held_copies'].every(k=>mf.some(f=>f.field===k)))throw Error('ARENA_ROOM_EXISTING_MICRO_SCHEMA_INCOMPLETE');
 const exists=collections.some(c=>c.collection===collection);
 const old=exists?await api('/fields/'+collection):[];
 const validate=(actual,complete=false)=>{
  if(actual.some(f=>f.field!=='id'&&!reservationFields.has(f.field)&&!fields.some(s=>s.field===f.field))||(complete&&!actual.some(f=>f.field==='id'&&f.type==='uuid')))throw Error('ARENA_ROOM_COLLECTION_CONFLICT');
  for(const f of fields){const a=actual.find(x=>x.field===f.field);if(!a){if(complete)throw Error('ARENA_ROOM_FIELD_MISSING:'+f.field);continue;}
   if(a.type!==f.type||a.schema?.is_nullable!==false||a.meta?.readonly!==f.meta.readonly||(f.field==='room_number'&&a.schema?.is_unique!==true)||(f.field==='state'&&a.schema?.default_value!=='draft'))throw Error('ARENA_ROOM_FIELD_CONFLICT:'+f.field);
  }
 };
 validate(old);
 const link=rows=>rows.filter(r=>r.collection===collection&&r.field==='album_edition');
 const links=link(await api('/relations'));
 if(links.length>1||links.some(r=>r.related_collection!==edition))throw Error('ARENA_ROOM_EDITION_RELATION_CONFLICT');
 const missing=fields.filter(f=>!old.some(x=>x.field===f.field));
 if(apply){
  if(!exists)await api('/collections','POST',{collection,meta:{note,icon:'event_seat'},schema:{},fields:[{field:'id',type:'uuid',schema:{is_primary_key:true},meta:{special:['uuid'],hidden:true,readonly:true}}]});
  for(const f of missing)await api('/fields/'+collection,'POST',f);
  if(!links.length)await api('/relations','POST',{collection,field:'album_edition',related_collection:edition,schema:{on_delete:'RESTRICT'}});
  validate(await api('/fields/'+collection),true);
  const verified=link(await api('/relations'));
  if(verified.length!==1||verified[0].related_collection!==edition)throw Error('ARENA_ROOM_EDITION_RELATION_READBACK_FAILED');
 }
 return {apply,verified:apply,collection,missing:missing.map(f=>f.field),draftOnly:true,inventoryChanged:false,journalChanged:false,roomOpened:false};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const apply=process.argv.includes('--apply');
 if(process.argv.slice(2).some(a=>a!=='--apply')||(apply&&process.env.AJINE_CONFIRM_ARENA_ROOM_DRAFTS!=='YES'))throw Error('ARENA_ROOM_DRAFT_SCHEMA_CONFIRMATION_REQUIRED');
 const token=process.env.AJINE_DIRECTUS_TOKEN;if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
 const api=async(path,method='GET',body)=>{
  const response=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
  if(!response.ok)throw Error(method+' '+path+' HTTP '+response.status);
  return response.status===204?null:(await response.json()).data;
 };
 console.log(JSON.stringify(await installArenaRoomDrafts(api,{apply}))); 
}
