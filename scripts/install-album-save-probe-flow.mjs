import { randomUUID } from 'node:crypto';
const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
const apply=process.argv.includes('--apply');
const name='AJINE Album Campaign Save Probe';
if(!token) throw Error('AJINE_DIRECTUS_ADMIN_TOKEN_REQUIRED');
async function req(path,method='GET',body){
 const r=await fetch(base+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(30000),...(body?{body:JSON.stringify(body)}:{})});
 if(!r.ok) throw Error(method+' '+path+' '+r.status);
 return (await r.json()).data;
}
const flows=await req('/flows?limit=-1&fields=id,name,status,operation');
const existing=flows.filter(f=>f.name===name);
if(existing.length) throw Error('FLOW_ALREADY_EXISTS_REVIEW_MANUALLY');
if(!apply){console.log(JSON.stringify({apply,existing:false,collection:'AJINE_Album_Campaigns',activationChanged:false}));process.exit(0);}
const flow=randomUUID(),read=randomUUID(),prepare=randomUUID(),probe=randomUUID();
// Install inactive until the Directus runtime secret and operation chain are reviewed.
await req('/flows','POST',{id:flow,name,status:'inactive',trigger:'event',accountability:'all',options:{type:'action',scope:['items.update'],collections:['AJINE_Album_Campaigns']}});
await req('/operations','POST',{id:probe,flow,name:'Read-only commercial probe',key:'probe',type:'request',position_x:57,position_y:1,options:{method:'POST',url:'https://ajine-nft-api.onrender.com/api/album-release/internal/save-probe',headers:[{header:'Authorization',value:'Bearer {{$env.AJINE_ALBUM_ARENA_SCHEDULE_TOKEN}}'},{header:'Content-Type',value:'application/json'}],body:'{"share":"{{prepare.share}}","manifestId":"{{prepare.manifestId}}"}'}});
await req('/operations','POST',{id:prepare,flow,name:'Validate saved campaign',key:'prepare',type:'exec',position_x:38,position_y:1,resolve:probe,options:{code:"module.exports = function(data) { const rows = data.campaign; const row = Array.isArray(rows) && rows.length === 1 ? rows[0] : null; if (!row || !/^ALBUM-BETA-share_[0-9]+$/.test(row.album_id) || !/^pub_[a-zA-Z0-9]+$/.test(row.manifest_id)) throw new Error('CAMPAIGN_IDENTITY_REQUIRED'); return {share:row.album_id.slice('ALBUM-BETA-'.length),manifestId:row.manifest_id}; };"}});
await req('/operations','POST',{id:read,flow,name:'Read saved campaign',key:'campaign',type:'item-read',position_x:19,position_y:1,resolve:prepare,options:{collection:'AJINE_Album_Campaigns',key:'{{$trigger.keys}}',query:{fields:['album_id','manifest_id']},permissions:'$full'}});
await req('/flows/'+flow,'PATCH',{operation:read});
console.log(JSON.stringify({flow,installed:true,status:'inactive',activationChanged:false,requiresRuntimeSecret:true}));
