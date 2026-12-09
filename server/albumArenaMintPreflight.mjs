import pg from 'pg';
import {Contract,JsonRpcProvider} from 'ethers';
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import {buildFirstBetaMetadata} from './nftBetaMetadataEndpoint.mjs';
export async function prepareArenaMint({registrationId,env=process.env}={}){
 const id=String(registrationId??'');
 if(!/^[1-9][0-9]*$/.test(id)||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('ARENA_MINT_INPUT_INVALID');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const {rows}=await db.query("SELECT id FROM public.ajine_sandbox_registrations WHERE id::text=$1 AND share_id='share_778187' AND arena_slot_number>0 AND arena_gathering_inspected_at IS NOT NULL",[id]);
 if(rows.length!==1)throw Error('ARENA_GATHERING_NOT_CONFIRMED');
 }finally{await db.end();}
 const e=await readCommercialPreprintRegistration(id,{env});
 if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||e.registrationId!==id||e.albumId!=='ALBUM-BETA-share_778187'||!/^COPY-BETA-[1-3]$/.test(e.copyNumber))throw Error('ARENA_MINT_EVIDENCE_INVALID');
 const metadata=await buildFirstBetaMetadata({registrationId:id,env,readRegistration:async()=>e});
 if(metadata.registrationId!==id||metadata.albumId!==e.albumId||metadata.copyNumber!==e.copyNumber)throw Error('ARENA_METADATA_MISMATCH');
 if(env.AJINE_AMOY_NFT_CONTRACT?.toLowerCase()!=='0xa8d7598d2be127727f15667f4f5b4773ff1ec361')throw Error('BURNABLE_CONTRACT_REQUIRED');
 const provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
 if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
 const contract=new Contract(env.AJINE_AMOY_NFT_CONTRACT,['function tokenIdForCopy(string,string) view returns (uint256)'],provider);
 const token=await contract.tokenIdForCopy(e.albumId,e.copyNumber);
 return {registrationId:id,albumId:e.albumId,copyNumber:e.copyNumber,metadataUri:'https://ajine-nft-api.onrender.com/beta/block-radius-copy/'+id+'.json',existingTokenId:token.toString(),status:token===0n?'preflight_ready':'reconciliation_required',mintAuthorized:false};
 }finally{provider.destroy();}
}
