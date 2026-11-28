import pg from 'pg';
import {createDecipheriv} from 'node:crypto';
import {processJingleIntake} from './pipeline2JingleProcessor.mjs';

// Internal service operation only. No public endpoint or client-supplied owner.
export async function recoverJingleIntake({reservationId,env=process.env,fetchImpl=fetch}={}){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(reservationId||''))throw Error('JINGLE_RESERVATION_INVALID');
 const token=env.AJINE_DIRECTUS_TOKEN;
 const key=env.AJINE_JINGLE_REGISTRY_KEY;
 if(!token||!env.AJINE_JINGLE_REGISTRY_DATABASE_URL||! /^[a-f0-9]{64}$/i.test(key||''))throw Error('JINGLE_INTAKE_NOT_CONFIGURED');
 async function read(collection,field,value){
  const url=new URL('https://directus-on-nft.onrender.com/items/'+collection);
  url.searchParams.set('filter['+field+'][_eq]',value);
  url.searchParams.set('limit','2');
  const r=await fetchImpl(url,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('JINGLE_INTAKE_READ_FAILED');
  const rows=(await r.json()).data;
  if(!Array.isArray(rows)||rows.length!==1)throw Error('JINGLE_INTAKE_IDENTITY_CONFLICT');
  return rows[0];
 }
 const execution=await read('NFT_Burn_Executions','id',reservationId);
 if(execution.id!==reservationId||execution.status!=='confirmed'||!/^0x[0-9a-f]{64}$/i.test(execution.transaction_hash||''))throw Error('JINGLE_BURN_NOT_CONFIRMED');
 const nft=await read('NFT_Registry','registration_id',String(execution.registration_id));
 if(String(nft.registration_id)!==String(execution.registration_id)||nft.burn_agreement_id!==execution.agreement_id||nft.burn_reward_selection!=='jingles'||nft.burn_agreement_version!=='jingles-v2'||typeof nft.burn_authorization_owner!=='string'||!nft.burn_authorization_owner.trim()||String(nft.contract_address).toLowerCase()+':'+String(nft.token_id)!==execution.nft_identity)throw Error('JINGLE_RECIPIENT_NOT_VERIFIED');
 const db=new pg.Client({connectionString:env.AJINE_JINGLE_REGISTRY_DATABASE_URL,connectionTimeoutMillis:5000,query_timeout:8000});
 await db.connect();
 try{
  const q=await db.query('SELECT payload FROM ajine_private.jingle_burns WHERE reservation_id=$1',[reservationId]);
  const p=q.rows[0]?.payload;
  if(q.rowCount!==1||!Buffer.isBuffer(p)||p.length<29)throw Error('JINGLE_PRIVATE_RECORD_MISSING');
  const d=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),p.subarray(0,12));
  d.setAAD(Buffer.from(reservationId));d.setAuthTag(p.subarray(12,28));
  const stored=JSON.parse(Buffer.concat([d.update(p.subarray(28)),d.final()]).toString('utf8'));
  for(const [field,value] of Object.entries({transactionHash:execution.transaction_hash,nftIdentity:execution.nft_identity,registrationId:execution.registration_id,agreementId:execution.agreement_id}))if(stored[field]!==value)throw Error('JINGLE_PRIVATE_RECORD_MISMATCH');
  return processJingleIntake({jingleIds:stored.jingleIds,recipientId:nft.burn_authorization_owner});
 }finally{await db.end();}
}
