// Pipeline 4: isolated native authentication gateway foundation.
// No public authentication or customer lookup is enabled in this checkpoint.
export const PROVENANCE_PREFIX='/api/provenance/v1/';
export function provenanceGateway(req,res,path,json){
 if(!path.startsWith(PROVENANCE_PREFIX))return false;
 if(path===PROVENANCE_PREFIX+'status'){
  if(req.method!=='GET'){json(res,405,{ok:false});return true;}
  json(res,200,{ok:true,version:1,authentication:'inactive'});
  return true;
 }
 if(['auth/request-pin','auth/verify-pin','auth/profile','auth/logout'].some(route=>path===PROVENANCE_PREFIX+route)){
  json(res,503,{ok:false,error:'provenance_auth_inactive'});
  return true;
 }
 json(res,404,{ok:false});return true;
}
