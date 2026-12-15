import pg from 'pg';
import {Contract,JsonRpcProvider} from 'ethers';
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import {buildFirstBetaMetadata} from './nftBetaMetadataEndpoint.mjs';
export async function prepareStandardMint({registrationId,env=process.env}={}){
 const id=String(registrationId??'');
 if(!/^[1-9][0-9]*$/.test(id)||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('STANDARD_MINT_INPUT_INVALID');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const {rows}=await db.query("SELECT r.id FROM public.ajine_sandbox_registrations r WHERE r.id::text=$1 AND r.arena_slot_number=0 AND (SELECT p.release_type FROM public.player_manifests p WHERE p.share_id=r.share_id ORDER BY p.id DESC LIMIT 1)='standard'",[id]);
 if(rows.length!==1)throw Error('STANDARD_RELEASE_NOT_CONFIRMED');
 }finally{await db.end();}
 const e=await readCommercialPreprintRegistration(id,{env});
 if(e.verified!==true||e.registrationVerified!==true||e.paymentRecordMatched!==true||e.ownershipVerified!==true||e.registrationId!==id||!/^ALBUM-BETA-share_[0-9]+$/.test(e.albumId)||!/^COPY-BETA-[1-9][0-9]*$/.test(e.copyNumber))throw Error('STANDARD_MINT_EVIDENCE_INVALID');
 const metadata=await buildFirstBetaMetadata({registrationId:id,env,readRegistration:async()=>e});
 if(metadata.registrationId!==id||metadata.albumId!==e.albumId||metadata.copyNumber!==e.copyNumber)throw Error('STANDARD_METADATA_MISMATCH');
 if(env.AJINE_STANDARD_PERMANENT_METADATA_ENABLED==='true'&&id!=='35'){
 const m=metadata.mysteryCard;
 if(m?.schemaVersion!=='ajine.permanent-mystery.v1'||m.assigned!==true||m.finalized!==true||!m.serial||!m.characterCode||!m.releaseCode||!m.rarity||![m.pairSha256,m.frontSha256,m.backSha256].every(v=>/^[a-f0-9]{64}$/.test(v??'')))throw Error('STANDARD_POLYGON_MYSTERY_REQUIRED');
 }
 if(env.AJINE_AMOY_NFT_CONTRACT?.toLowerCase()!=='0xa8d7598d2be127727f15667f4f5b4773ff1ec361')throw Error('BURNABLE_CONTRACT_REQUIRED');
 const provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
 if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
 const contract=new Contract(env.AJINE_AMOY_NFT_CONTRACT,['function tokenIdForCopy(string,string) view returns (uint256)'],provider);
 const token=await contract.tokenIdForCopy(e.albumId,e.copyNumber);
 return {registrationId:id,albumId:e.albumId,copyNumber:e.copyNumber,metadataUri:'https://ajine-nft-api.onrender.com/beta/block-radius-copy/'+id+'.json',existingTokenId:token.toString(),status:token===0n?'preflight_ready':'reconciliation_required',mintAuthorized:false};
 }finally{provider.destroy();}
}
