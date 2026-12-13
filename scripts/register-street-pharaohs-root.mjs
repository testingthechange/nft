const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_ROOT_REGISTRATION!=='YES')throw Error('CONFIRM_ROOT_REGISTRATION_REQUIRED');
async function api(path,method='GET',body){
 const res=await fetch('https://directus-on-nft.onrender.com'+path,{method,redirect:'error',signal:AbortSignal.timeout(30000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!res.ok)throw Error(method+' '+path+' HTTP '+res.status);
 return (await res.json()).data;
}
const cp='/items/AJINE_Master_Collections', hp='/items/AJINE_Characters';
const codes=Array.from({length:12},(_,i)=>'AJINE-'+String(i+1).padStart(2,'0'));
const collections=await api(cp+'?limit=-1');
const roots=collections.filter(c=>c.collection_code==='STREET-PHARAOHS');
if(roots.length>1)throw Error('DUPLICATE_ROOT');
let root=roots[0];
if(root&&(root.collection_name!=='Street Pharaohs'||root.status!=='draft'||root.distribution_enabled!==false))throw Error('ROOT_STATE_CONFLICT');
const chars=await api(hp+'?limit=-1');
const members=chars.filter(c=>codes.includes(c.character_code));
if(members.length!==12||new Set(members.map(c=>c.character_code)).size!==12||members.some(c=>c.status!=='draft'||(c.master_collection!=null&&c.master_collection!==root?.id)))throw Error('CHARACTER_STATE_CONFLICT');
console.log(JSON.stringify({apply,rootExists:!!root,characters:members.length,linksRequired:members.filter(c=>c.master_collection==null).length,inventoryChanged:false,distributionActive:false}));
if(apply){
 if(!root)root=await api(cp,'POST',{collection_code:'STREET-PHARAOHS',collection_name:'Street Pharaohs',status:'draft',distribution_enabled:false});
 if(!root?.id)throw Error('ROOT_ID_MISSING');
 const pending=members.filter(c=>c.master_collection==null);
 if(pending.length)await api(hp,'PATCH',{keys:pending.map(c=>c.id),data:{master_collection:root.id}});
 const actual=await api(cp+'/'+root.id);
 const linked=await api(hp+'?limit=-1');
 if(actual.collection_code!=='STREET-PHARAOHS'||actual.status!=='draft'||actual.distribution_enabled!==false||codes.some(code=>linked.filter(c=>c.character_code===code&&c.master_collection===root.id&&c.status==='draft').length!==1))throw Error('ROOT_READBACK_FAILED');
 console.log(JSON.stringify({rootId:root.id,charactersLinked:12,registered:true,inventoryChanged:false,distributionActive:false}));
}
