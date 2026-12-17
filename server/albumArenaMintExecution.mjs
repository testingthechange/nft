import {prepareArenaMint} from './albumArenaMintPreflight.mjs';
import {runFirstBetaMint} from './nftBetaMintExecution.mjs';
import {uncertainMintHash} from './arenaMintReconciliation.mjs';
export async function executeArenaMint(db,{registrationId,env=process.env,preflight=prepareArenaMint,mint=runFirstBetaMint,resumeHeld=false,confirmUnminted}={}){
 if(env.AJINE_ALBUM_ARENA_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_DELIVERY_READY!=='true')throw Error('ARENA_MINT_DISABLED');
 if(resumeHeld&&(env.AJINE_CONFIRM_ARENA_MINT_RECONCILIATION!=='YES'||typeof confirmUnminted!=='function'||env.AJINE_ARENA_MACRO_PO_SHARE!==env.AJINE_ALBUM_ARENA_MINT_SHARE))throw Error('ARENA_RECOVERY_NOT_CONFIRMED');
 const p=await preflight({registrationId,env,nftDb:db});
 if(p.status!=='preflight_ready'||p.existingTokenId!=='0')return {status:'reconciliation_required'};
 if(resumeHeld&&(p.albumId!=='ALBUM-BETA-'+env.AJINE_ALBUM_ARENA_MINT_SHARE||!await confirmUnminted(p)))throw Error('ARENA_RECOVERY_CHAIN_NOT_CLEAR');
 const {rows}=resumeHeld
  ?await db.query("UPDATE ajine_private.album_arena_mint_attempts SET status='started',updated_at=now() WHERE registration_id=$1 AND album_id=$2 AND copy_number=$3 AND status='reconciliation_required' AND transaction_hash IS NULL AND token_id IS NULL RETURNING registration_id",[p.registrationId,p.albumId,p.copyNumber])
  :await db.query("INSERT INTO ajine_private.album_arena_mint_attempts(registration_id,album_id,copy_number,status) VALUES($1,$2,$3,'started') ON CONFLICT DO NOTHING RETURNING registration_id",[p.registrationId,p.albumId,p.copyNumber]);
 if(rows.length!==1)return {status:'existing_attempt_held'};
 try{
 const result=await mint({registrationId:p.registrationId,metadataUri:p.metadataUri,env});
 const stored=result.mintVerified===true&&result.stored===true&&String(result.registrationId)===p.registrationId&&result.chainId===80002&&/^0x[0-9a-fA-F]{64}$/.test(result.transactionHash||'')&&/^[1-9][0-9]*$/.test(String(result.tokenId));
 const status=stored?'stored':'reconciliation_required';
 await db.query("UPDATE ajine_private.album_arena_mint_attempts SET status=$2,transaction_hash=$3,token_id=$4,updated_at=now() WHERE registration_id=$1",[p.registrationId,status,result.transactionHash??null,result.tokenId??null]);
 return {status,registrationId:p.registrationId};
 }catch(e){
 await db.query("UPDATE ajine_private.album_arena_mint_attempts SET status='reconciliation_required',transaction_hash=COALESCE(transaction_hash,$2),updated_at=now() WHERE registration_id=$1",[p.registrationId,uncertainMintHash(e)]);
 throw e;
 }
}

