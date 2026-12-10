import {prepareStandardMint} from './albumStandardMintPreflight.mjs';
import {runFirstBetaMint} from './nftBetaMintExecution.mjs';
export async function executeStandardMint(db,{registrationId,env=process.env,preflight=prepareStandardMint,mint=runFirstBetaMint}={}){
 if(env.AJINE_ALBUM_STANDARD_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_ENDPOINT_ENABLED!=='true'||env.AJINE_AMOY_MINT_ENABLED!=='true'||env.AJINE_BETA_MINT_DELIVERY_READY!=='true')throw Error('STANDARD_MINT_DISABLED');
 const p=await preflight({registrationId,env});
 if(p.status!=='preflight_ready'||p.existingTokenId!=='0')return {status:'reconciliation_required'};
 const {rows}=await db.query("INSERT INTO ajine_private.album_arena_mint_attempts(registration_id,album_id,copy_number,status) VALUES($1,$2,$3,'started') ON CONFLICT DO NOTHING RETURNING registration_id",[p.registrationId,p.albumId,p.copyNumber]);
 if(rows.length!==1)return {status:'existing_attempt_held'};
 try{
 const result=await mint({registrationId:p.registrationId,metadataUri:p.metadataUri,env});
 const stored=result.mintVerified===true&&result.stored===true&&String(result.registrationId)===p.registrationId&&result.chainId===80002&&/^0x[0-9a-fA-F]{64}$/.test(result.transactionHash||'')&&/^[1-9][0-9]*$/.test(String(result.tokenId));
 const status=stored?'stored':'reconciliation_required';
 await db.query("UPDATE ajine_private.album_arena_mint_attempts SET status=$2,transaction_hash=$3,token_id=$4,updated_at=now() WHERE registration_id=$1",[p.registrationId,status,result.transactionHash??null,result.tokenId??null]);
 return {status,registrationId:p.registrationId};
 }catch(e){
 await db.query("UPDATE ajine_private.album_arena_mint_attempts SET status='reconciliation_required',updated_at=now() WHERE registration_id=$1",[p.registrationId]);
 throw e;
 }
}
