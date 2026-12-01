import {randomBytes,randomInt,createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {withMarketplaceDatabase} from './marketplacePersistence.mjs';
import {resolveRegisteredSkinCustomer} from './encryptedCustomerRegistration.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
function digest(id,code){const key=process.env.AJINE_CUSTOMER_REGISTRY_KEY;if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('KEY_REQUIRED');return createHmac('sha256',Buffer.from(key,'hex')).update('skin-pin-v2:'+id+':'+code).digest('hex');}
export async function issueSkinPin(email){
 const customer=await resolveRegisteredSkinCustomer(email);
 if(!customer)return {status:404};
 const id=randomBytes(32).toString('hex'),code=String(randomInt(1000000)).padStart(6,'0');
 const reserved=await withMarketplaceDatabase(async db=>{
  await db.query('BEGIN');
  try{
   await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',[customer.accountId]);
   const recent=await db.query("SELECT count(*)::int AS n FROM ajine_private.skin_email_challenges WHERE account_id=$1 AND created_at>now()-interval '5 minutes'",[customer.accountId]);
   if(recent.rows[0].n>=1){await db.query('COMMIT');return false;}
   await db.query("INSERT INTO ajine_private.skin_email_challenges(id,account_id,digest,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",[id,customer.accountId,digest(id,code)]);
   await db.query('COMMIT');return true;
  }catch(e){await db.query('ROLLBACK');throw e;}
 });
 if(!reserved)return {status:429};
 const result=await sendMarketplaceEmail({recipient:customer.email,subject:'AJINE Skin App verification PIN',body:'Your AJINE verification PIN is '+code+'. It expires in five minutes. Do not share this PIN. If you did not request it, ignore this email.',noticeId:'skin-pin-'+id});
 if(!result.accepted)throw Error('SEND_FAILED');
 await withMarketplaceDatabase(db=>db.query('UPDATE ajine_private.skin_email_challenges SET sent=true WHERE id=$1',[id]));
 return {status:200,challengeId:id};
}
export async function verifySkinPin(id,code){
 if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id)||typeof code!=='string'||!/^\d{6}$/.test(code))return {status:400};
 return withMarketplaceDatabase(async db=>{
  await db.query('BEGIN');
  try{
   const {rows}=await db.query('SELECT * FROM ajine_private.skin_email_challenges WHERE id=$1 AND sent AND NOT consumed AND attempts<5 AND expires_at>now() FOR UPDATE',[id]);
   const c=rows[0];
   if(!c){await db.query('COMMIT');return {status:401};}
   const valid=timingSafeEqual(Buffer.from(c.digest,'hex'),Buffer.from(digest(id,code),'hex'));
   await db.query('UPDATE ajine_private.skin_email_challenges SET attempts=attempts+1, consumed=$2 WHERE id=$1',[id,valid]);
   if(!valid){await db.query('COMMIT');return {status:401};}
   const token=randomBytes(32).toString('hex');
   await db.query("INSERT INTO ajine_private.skin_email_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '30 minutes')",[hash(token),c.account_id]);
   await db.query('COMMIT');return {status:200,sessionToken:token,accountId:c.account_id};
  }catch(e){await db.query('ROLLBACK');throw e;}
 });
}

export async function readSkinSession(token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return null;
 return withMarketplaceDatabase(async db=>{
  const {rows}=await db.query('SELECT account_id,expires_at FROM ajine_private.skin_email_sessions WHERE token_hash=$1 AND expires_at>now()',[hash(token)]);
  return rows[0]?{accountId:rows[0].account_id,expiresAt:rows[0].expires_at}:null;
 });
}
export async function revokeSkinSession(token){
 if(typeof token!=='string'||!/^[a-f0-9]{64}$/.test(token))return;
 await withMarketplaceDatabase(db=>db.query('DELETE FROM ajine_private.skin_email_sessions WHERE token_hash=$1',[hash(token)]));
}
