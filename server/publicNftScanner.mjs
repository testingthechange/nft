// Read-only NFT registration verification. Registry evidence is not a live chain readback.
const BASE='https://directus-on-nft.onrender.com/items/';
const ADDRESS=/^0x[a-fA-F0-9]{40}$/;
const TOKEN=/^[1-9][0-9]{0,77}$/;
export function parseNftScan(input){
 if(typeof input!=='string'||input.length>1024)return null;
 let value=input.trim();
 try {
  if(value.startsWith('https://')){
   const u=new URL(value);
   if(!['ajinenft.online','www.ajinenft.online'].includes(u.hostname)||
      !['/verify','/verify/','/scan','/scan/'].includes(u.pathname)||
      u.username||u.password||u.port)return null;
   const keys=[...u.searchParams.keys()];
   if(keys.some(k=>!['contract','tokenId'].includes(k)))return null;
   value=`${u.searchParams.get('contract')||''}:${u.searchParams.get('tokenId')||''}`;
  }
 }catch{return null;}
 const parts=value.split(':');
 if(parts.length!==2||!ADDRESS.test(parts[0])||!TOKEN.test(parts[1]))return null;
 return {contract:parts[0].toLowerCase(),tokenId:parts[1]};
}
async function query(collection,filters,fields,token,request){
 const u=new URL(BASE+collection);
 for(const [field,value] of Object.entries(filters))u.searchParams.set('filter['+field+'][_eq]',String(value));
 u.searchParams.set('fields',fields);u.searchParams.set('limit','2');
 const res=await request(u.toString(),{method:'GET',redirect:'error',
  headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(9000)});
 if(!res.ok)throw Error('NFT_SCANNER_DIRECTUS_UNAVAILABLE');
 const items=(await res.json()).data;
 if(!Array.isArray(items)||items.length>1)throw Error('NFT_SCANNER_AMBIGUOUS');
 return items;
}
export async function validateNftScan(raw,{env=process.env,request=fetch}={}){
 const key=parseNftScan(raw);
 if(!key)return {ok:false,error:'invalid_nft_identifier'};
 const auth=env.AJINE_DIRECTUS_TOKEN;
 if(!auth)throw Error('NFT_SCANNER_NOT_CONFIGURED');
 const candidates=await query('NFT_Registry',{token_id:key.tokenId},
  'id,registration_id,contract_address,token_id,polygon_network,mint_status,album_registration_link,transaction_hash',auth,request);
 const nft=candidates.filter(row=>row.contract_address?.toLowerCase()===key.contract&&String(row.token_id)===key.tokenId);
 if(!nft.length)return {ok:true,found:false,status:'not_found',chainVerified:false,ownershipVerified:false};
 if(nft.length!==1)throw Error('NFT_SCANNER_DUPLICATE');
 const item=nft[0];
 if(item.polygon_network!=='polygon-amoy'||!/^0x[a-fA-F0-9]{64}$/.test(item.transaction_hash||''))throw Error('NFT_SCANNER_UNVERIFIED_MINT_DATA');
 const registration=await query('Abum_Registration',{registration_id:item.registration_id},
  'id,registration_id,album_copy_number',auth,request);
 const match=registration.find(x=>x.id===item.album_registration_link&&x.registration_id===item.registration_id);
 if(!match)throw Error('NFT_SCANNER_REGISTRATION_MISMATCH');
 const burns=await query('Burn_Registry',{nft_link:item.id},
  'nft_link,burn_status,burn_transaction_hash',auth,request);
 if(burns.some(x=>x.nft_link!==item.id))throw Error('NFT_SCANNER_BURN_MISMATCH');
 const confirmed=burns.some(x=>x.burn_status==='confirmed'&&/^0x[a-fA-F0-9]{64}$/.test(x.burn_transaction_hash||''));
 const pending=burns.length>0&&!confirmed;
 const status=confirmed?'burn_record_confirmed':pending?'burn_record_pending':item.mint_status==='minted'?'mint_recorded':'other_registry_status';
 return {ok:true,found:true,assetType:'nft',status,copyNumber:match.album_copy_number,
  network:'polygon-amoy',chainId:80002,tokenId:item.token_id,
  // These flags remain false until independently verified by Polygon RPC.
  registryVerified:true,chainVerified:false,ownershipVerified:false,
  message:confirmed?'Burn recorded in AJINE registry; not independently chain-verified':
   pending?'A burn record exists but is not confirmed':'Mint recorded in AJINE registry; not independently chain-verified'};
}
