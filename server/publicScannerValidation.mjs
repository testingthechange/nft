// Public, read-only registration lookup for a high-entropy Jingle identifier.
// Do not return the registered owner, burn number, source NFT, or private registry.
const BASE='https://directus-on-nft.onrender.com/items/';
const ID=/^AJINE-JINGLE-[A-F0-9]{64}$/;
export function normalizeScannerInput(raw){
 if(typeof raw!=='string'||raw.length>512)return null;
 const value=raw.trim();
 if(ID.test(value))return value;
 try{
  const u=new URL(value);
  if(u.protocol!=='https:'||!['ajinenft.online','www.ajinenft.online'].includes(u.hostname)||
     !['/verify','/verify/','/scan','/scan/'].includes(u.pathname)||
     u.username||u.password||u.port)return null;
  const jingleId=u.searchParams.get('jingleId');
  return ID.test(jingleId||'')?jingleId:null;
 }catch{return null}
}
async function query(collection,field,value,fields,token,request){
 const u=new URL(BASE+collection);
 u.searchParams.set('filter['+field+'][_eq]',value);
 u.searchParams.set('fields',fields);
 u.searchParams.set('limit','2');
 const response=await request(u.toString(),{
  method:'GET',headers:{Authorization:'Bearer '+token},
  redirect:'error',signal:AbortSignal.timeout(8000)
 });
 if(!response.ok)throw Error('SCANNER_REGISTRY_UNAVAILABLE');
 const data=(await response.json()).data;
 if(!Array.isArray(data)||data.length>1)throw Error('SCANNER_REGISTRY_AMBIGUOUS');
 return data;
}
export async function validatePublicJingle(input,{env=process.env,request=fetch}={}){
 const id=normalizeScannerInput(input);
 if(!id)return {ok:false,error:'invalid_jingle_identifier'};
 if(!env.AJINE_DIRECTUS_TOKEN)throw Error('SCANNER_NOT_CONFIGURED');
 const rows=await query('Jingle_Registry','jingle_id',id,
   'jingle_id,registration_status',env.AJINE_DIRECTUS_TOKEN,request);
 if(!rows.length)return {ok:true,found:false,result:'not_found',authenticityVerified:false,ownershipVerified:false};
 if(rows[0].jingle_id!==id||typeof rows[0].registration_status!=='string')
  throw Error('SCANNER_REGISTRY_INVALID');
 const provenance=await query('Provenance_Registry','jingle_reference',id,
   'jingle_reference,authenticity_status',env.AJINE_DIRECTUS_TOKEN,request);
 if(provenance.some(row=>row.jingle_reference!==id))throw Error('SCANNER_PROVENANCE_MISMATCH');
 // A registry entry is NOT proof of current ownership or completed on-chain provenance.
 // Defer authenticity until a separate, explicit verified-proof contract exists.
 return {ok:true,found:true,result:'registered',
   assetType:'jingle',registryStatus:'registered',
   provenanceStatus:provenance.length?'recorded_not_independently_verified':'not_yet_linked',
   authenticityVerified:false,ownershipVerified:false};
}
