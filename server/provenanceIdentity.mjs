import {randomBytes,randomInt,createHmac,createHash,timingSafeEqual} from 'node:crypto';
import {withMarketplaceDatabase as database} from './marketplacePersistence.mjs';
import {resolveRegisteredSkinCustomer,resolveLabRecipient} from './encryptedCustomerRegistration.mjs';
import {sendMarketplaceEmail} from './marketplaceResend.mjs';
const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const random=()=>randomBytes(32).toString('hex');
const hash=v=>createHash('sha256').update(v).digest('hex');
function mac(v){const key=process.env.AJINE_CUSTOMER_REGISTRY_KEY;if(!/^[a-f0-9]{64}$/i.test(key||''))throw Error('KEY_REQUIRED');return createHmac('sha256',Buffer.from(key,'hex')).update('provenance-v1:'+v).digest('hex');}
async function tx(fn){return database(async db=>{await db.query('BEGIN');try{const r=await fn(db);await db.query('COMMIT');return r;}catch(e){await db.query('ROLLBACK');throw e;}});}
async function limit(db,scope,max){
 const {rows}=await db.query("INSERT INTO ajine_private.provenance_rate_limits(scope_hash,window_start,attempts) VALUES($1,date_trunc('hour',now()),1) ON CONFLICT(scope_hash,window_start) DO UPDATE SET attempts=provenance_rate_limits.attempts+1 WHERE provenance_rate_limits.attempts<$2 RETURNING attempts",[mac(scope),max]);
 return rows.length===1;
}
// Caller must enforce trusted ingress and request-size limits before exposing this engine.
export async function requestProvenancePin(email){
 if(typeof email!=='string'||email.length>254||!/^\S+@\S+\.\S+$/.test(email.trim()))return {status:400};
 const normalized=email.trim().toLowerCase(),id=random();
 const customer=await resolveRegisteredSkinCustomer(normalized);
 const code=String(randomInt(1000000)).padStart(6,'0');
 const reserved=await tx(async db=>{
 await db.query('SELECT pg_advisory_xact_lock(hashtext($1))',['provenance:email:'+normalized]);
 if(customer){
 const {rows}=await db.query("SELECT GREATEST(1,CEIL(EXTRACT(EPOCH FROM (created_at+interval '5 minutes'-now()))))::int AS retry_after FROM ajine_private.provenance_pin_challenges WHERE account_id=$1 AND created_at>now()-interval '5 minutes' ORDER BY created_at DESC LIMIT 1",[customer.accountId]);
 if(rows.length)return {status:429,error:'pin_cooldown',retryAfterSeconds:rows[0].retry_after};
 }
 const global=await limit(db,'global-request',60);
 const allowed=global&&await limit(db,'email:'+normalized,5);
 if(!allowed){
 const {rows}=await db.query("SELECT GREATEST(1,CEIL(EXTRACT(EPOCH FROM (date_trunc('hour',now())+interval '1 hour'-now()))))::int AS retry_after");
 return {status:429,error:'pin_hourly_limit',retryAfterSeconds:rows[0].retry_after};
 }
 if(!customer)return {status:200,challengeId:id};
 await db.query("INSERT INTO ajine_private.provenance_pin_challenges(id,account_id,digest,expires_at) VALUES($1,$2,$3,now()+interval '5 minutes')",[id,customer.accountId,mac(id+':'+code)]);
 return null;
 });
 if(reserved)return reserved;
 const result=await sendMarketplaceEmail({recipient:customer.email,subject:'AJINE Provenance verification PIN',body:'Your verification PIN is '+code+'. It expires in five minutes. Do not share this PIN.',noticeId:'provenance-pin-'+id});
 if(!result.accepted)throw Error('PIN_DELIVERY_FAILED');
 await database(db=>db.query('UPDATE ajine_private.provenance_pin_challenges SET sent=true WHERE id=$1',[id]));
 return {status:200,challengeId:id};
}
export async function verifyProvenancePin(id,code){
 if(!hex(id)||typeof code!=='string'||!/^\d{6}$/.test(code))return {status:400};
 return tx(async db=>{
 const {rows}=await db.query('SELECT * FROM ajine_private.provenance_pin_challenges WHERE id=$1 AND sent AND NOT consumed AND attempts<5 AND expires_at>now() FOR UPDATE',[id]);
 const c=rows[0];if(!c)return {status:401};
 const valid=timingSafeEqual(Buffer.from(c.digest,'hex'),Buffer.from(mac(id+':'+code),'hex'));
 await db.query('UPDATE ajine_private.provenance_pin_challenges SET attempts=attempts+1,consumed=$2 WHERE id=$1',[id,valid]);
 if(!valid)return {status:401};
 const token=random();
 await db.query("INSERT INTO ajine_private.provenance_sessions(token_hash,account_id,expires_at) VALUES($1,$2,now()+interval '7 days')",[hash(token),c.account_id]);
 return {status:200,sessionToken:token};
 });
}
export async function provenanceProfile(token,{internal=false}={}){
 if(!hex(token))return {status:401};
 const session=await database(async db=>(await db.query('SELECT account_id FROM ajine_private.provenance_sessions WHERE token_hash=$1 AND expires_at>now()',[hash(token)])).rows[0]);
 if(!session)return {status:401};
 const recipient=await resolveLabRecipient(session.account_id);
 const customer=await resolveRegisteredSkinCustomer(recipient.email);
 if(!customer||customer.accountId!==session.account_id)return {status:401};
 await database(db=>db.query("UPDATE ajine_private.provenance_sessions SET expires_at=now()+interval '7 days' WHERE token_hash=$1 AND expires_at>now() AND expires_at<now()+interval '6 days'",[hash(token)]));
 return {status:200,firstName:customer.firstName,lastName:customer.lastName,email:customer.email,...(internal?{accountId:session.account_id}:{})};
}
export async function revokeProvenanceSession(token){
 if(hex(token))await database(db=>db.query('DELETE FROM ajine_private.provenance_sessions WHERE token_hash=$1',[hash(token)]));
 return {status:200};
}
