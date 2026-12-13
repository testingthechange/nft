import pg from 'pg';
import {executeMacroBlueprint} from './macroBlueprintDiluter.mjs';
import {readMasterCollections} from './masterCollectionsRead.mjs';
import {readMasterCharacters} from './masterCharactersRead.mjs';
import {readMasterReleases} from './masterReleasesRead.mjs';

// Operator-only; never expose as a public endpoint.
export async function readApprovalInputs(requestId,rootReleaseId){
 if(!/^[1-9][0-9]*$/.test(String(requestId)))throw Error('INVALID_REQUEST_ID');
 const token=process.env.AJINE_DIRECTUS_TOKEN;
 if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
 const res=await fetch('https://directus-on-nft.onrender.com/items/AJINE_Macro_Allocation_Requests/'+requestId,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error('REQUEST_READ_FAILED');
 const {data:request}=await res.json();
 const [c,h,r]=(await Promise.all([readMasterCollections(),readMasterCharacters(),readMasterReleases()])).map(JSON.parse);
 if(c.schemaVersion!=='mystery.collections.v1'||h.schemaVersion!=='mystery.characters.v1'||r.schemaVersion!=='mystery.releases.v1')throw Error('MASTER_SCHEMA_MISMATCH');
 return {request,collections:c.collections,characters:h.characters,releases:r.releases,rootReleaseId};
}
export async function readApprovalPreview(requestId,rootReleaseId){
 return executeMacroBlueprint(await readApprovalInputs(requestId,rootReleaseId));
}
export async function approveMacroRequest({requestId,rootReleaseId,approvedDigest,apply=false}){
 const p=await readApprovalPreview(requestId,rootReleaseId);
 if(!apply)return {...p,approvalRecorded:false};
 if(approvedDigest!==p.digest)throw Error('OPERATOR_DIGEST_MISMATCH');
 const url=process.env.AJINE_MACRO_APPROVER_DATABASE_URL;
 if(!url)throw Error('APPROVER_URL_REQUIRED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:10000});
 try{
 await client.connect();
 await client.query('BEGIN');
 const {rows:[identity]}=await client.query("SELECT current_database()='ajine_nft_postgres' AND current_user='macro_prod_approver' AND session_user=current_user AS ok");
 if(identity?.ok!==true)throw Error('APPROVER_IDENTITY_MISMATCH');
 const args=[p.eventId,p.rootReleaseId,p.collectionCode,p.quantity,JSON.stringify(p.releases),p.digest];
 await client.query('INSERT INTO ajine_private.macro_allocation_approvals(event_id,source_release,collection_code,quantity,releases,blueprint_digest) VALUES($1,$2,$3,$4,$5::jsonb,$6) ON CONFLICT(event_id) DO NOTHING',args);
 const result=await client.query('SELECT event_id FROM ajine_private.macro_allocation_approvals WHERE event_id=$1 AND source_release=$2 AND collection_code=$3 AND quantity=$4 AND releases=$5::jsonb AND blueprint_digest=$6',args);
 if(result.rowCount!==1)throw Error('APPROVAL_CONFLICT');
 await client.query('COMMIT');
 return {...p,approvalRecorded:true,inventoryChanged:false};
 }catch(e){await client.query('ROLLBACK').catch(()=>{});throw Error('APPROVAL_REGISTRATION_FAILED');}finally{await client.end().catch(()=>{});}
}
