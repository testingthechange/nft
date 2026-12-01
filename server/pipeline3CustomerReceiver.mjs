import {createDecipheriv} from 'node:crypto';
export function decodePipeline3Customer(body,{env=process.env}={}){
 const key=env.AJINE_PIPELINE3_TRANSPORT_KEY||'';
 if(!/^[a-fA-F0-9]{64}$/.test(key))throw Error('PIPELINE3_KEY_REQUIRED');
 if(body?.schema_version!==1||body.event_type!=='customer.identity.confirmed'||body.algorithm!=='aes-256-gcm')throw Error('PIPELINE3_ENVELOPE_INVALID');
 const iv=Buffer.from(body.iv||'','base64'),tag=Buffer.from(body.tag||'','base64'),data=Buffer.from(body.ciphertext||'','base64');
 if(iv.length!==12||tag.length!==16||!data.length||data.length>4096)throw Error('PIPELINE3_ENVELOPE_INVALID');
 const d=createDecipheriv('aes-256-gcm',Buffer.from(key,'hex'),iv);
 d.setAAD(Buffer.from('ajine.pipeline3.customer.v1'));d.setAuthTag(tag);
 const {customer_id,first_name,last_name,verified_email}=JSON.parse(Buffer.concat([d.update(data),d.final()]).toString('utf8'));
 if(!/^user_[A-Za-z0-9]+$/.test(customer_id||'')||![first_name,last_name].every(v=>typeof v==='string'&&v.trim()&&v.length<=120)||typeof verified_email!=='string'||verified_email.length>254||!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(verified_email))throw Error('PIPELINE3_PROFILE_INVALID');
 const name=(first_name.trim()+' '+last_name.trim()).replace(/\s+/g,' ');
 if(name.length>120)throw Error('PIPELINE3_PROFILE_INVALID');
 return {registered_owner_id:customer_id,registration_date:new Date().toISOString(),customer:{clerk_user_id:customer_id,clerk_issuer:env.AJINE_CUSTOMER_CLERK_ISSUER,registered_email:verified_email.trim().toLowerCase(),registered_name:name,registered_first_name:first_name.trim(),registered_last_name:last_name.trim(),profile_source:'verified_clerk_pipeline3'}};
}
