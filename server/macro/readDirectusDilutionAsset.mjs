import {createHash} from 'node:crypto';
const ORIGIN='https://directus-on-nft.onrender.com';
const MAX_BYTES=20*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const png=Buffer.from([137,80,78,71,13,10,26,10]);

function validImage(bytes,type){
 if(type==='image/png')return bytes.length>=45&&bytes.subarray(0,8).equals(png)&&bytes.readUInt32BE(8)===13&&bytes.toString('ascii',12,16)==='IHDR'&&
  bytes.readUInt32BE(16)>0&&bytes.readUInt32BE(20)>0&&bytes.readUInt32BE(bytes.length-12)===0&&bytes.toString('ascii',bytes.length-8,bytes.length-4)==='IEND';
 if(type==='image/jpeg')return bytes.length>8&&bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes[bytes.length-2]===255&&bytes[bytes.length-1]===217;
 return false;
}
export async function readDirectusDilutionAsset({id,type,expectedBytes,token=process.env.AJINE_DIRECTUS_TOKEN||process.env.DIRECTUS_TOKEN,fetcher=fetch}={}){
 const size=Number(expectedBytes);
 if(!uuid.test(id||'')||!['image/png','image/jpeg'].includes(type)||!Number.isSafeInteger(size)||size<1||size>MAX_BYTES||!token)throw Error('SANDBOX_ARTWORK_FILE_OR_TOKEN_REQUIRED');
 const r=await fetcher(ORIGIN+'/assets/'+id,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!r.ok||r.headers.get('content-type')?.split(';')[0].trim().toLowerCase()!==type||!r.body)throw Error('SANDBOX_ARTWORK_HTTP_READ_FAILED:'+id);
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{
  while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>size||n>MAX_BYTES)throw Error('SANDBOX_ARTWORK_SIZE_MISMATCH:'+id);chunks.push(Buffer.from(value));}
 }catch(error){await reader.cancel().catch(()=>{});throw error;}finally{reader.releaseLock();}
 const bytes=Buffer.concat(chunks,n);
 if(n!==size||!validImage(bytes,type))throw Error('SANDBOX_ARTWORK_BYTES_INVALID:'+id);
 return {id,type,bytes,sha256:sha(bytes)};
}

