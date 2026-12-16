import pg from 'pg';
import {Contract,JsonRpcProvider} from 'ethers';
import {readCommercialPreprintRegistration} from './nftCommercialPreprintEvidence.mjs';
import {verifyArenaMintEditionTarget} from './arenaMintEditionTarget.mjs';
import {buildFirstBetaMetadata} from './nftBetaMetadataEndpoint.mjs';
import {assertArenaPermanentMintEnabled,deliverArenaPermanentPackage} from './arenaPermanentPackage.mjs';
import {queueAlbumBackRegistration} from './albumBackAutomation.mjs';
export async function prepareArenaMint({registrationId,env=process.env,nftDb,deliver=deliverArenaPermanentPackage,albumBack=queueAlbumBackRegistration}={}){
 const id=String(registrationId??''),share=env.AJINE_ALBUM_ARENA_MINT_SHARE;
 if(!/^[1-9][0-9]*$/.test(id)||!/^share_[0-9]+$/.test(share??'')||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('ARENA_MINT_INPUT_INVALID');
 const db=new pg.Client({connectionString:env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:7000});
 await db.connect();
 let row;
 try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('DATABASE_IDENTITY_MISMATCH');
 const {rows}=await db.query("SELECT r.id,r.share_id,r.copy_number,r.arena_slot_number,r.micro_edition_snapshot,p.manifest_id,p.release_type FROM public.ajine_sandbox_registrations r JOIN LATERAL (SELECT \"publishId\" AS manifest_id,release_type FROM public.player_manifests WHERE share_id=r.share_id ORDER BY id DESC LIMIT 1) p ON true WHERE r.id::text=$1 AND r.share_id=$2 AND r.arena_slot_number>0 AND r.arena_gathering_inspected_at IS NOT NULL",[id,share]);
 if(rows.length!==1)throw Error('ARENA_GATHERING_NOT_CONFIRMED');
 row=rows[0];
 }finally{await db.end();}
 const e=await readCommercialPreprintRegistration(id,{env});
 verifyArenaMintEditionTarget(e,row,{share,registrationId:id});
 assertArenaPermanentMintEnabled(e,env);
 if(env.AJINE_AMOY_NFT_CONTRACT?.toLowerCase()!=='0xa8d7598d2be127727f15667f4f5b4773ff1ec361')throw Error('BURNABLE_CONTRACT_REQUIRED');
 const provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL);
 try{
 if((await provider.getNetwork()).chainId!==80002n)throw Error('WRONG_CHAIN');
 const contract=new Contract(env.AJINE_AMOY_NFT_CONTRACT,['function tokenIdForCopy(string,string) view returns (uint256)'],provider);
 const token=await contract.tokenIdForCopy(e.albumId,e.copyNumber);
 if(token===0n&&nftDb){
  const delivered=await deliver(nftDb,e,{env});
  if(delivered.delivered!==true)throw Error('ARENA_PERMANENT_DELIVERY_REQUIRED');
  const back=await albumBack(id,{env});
  if(back?.stored!==true||back.registrationMatched!==true)throw Error('ARENA_ALBUM_BACK_DELIVERY_REQUIRED');
 }
 // Read the actual final metadata before allowing the existing mint executor.
 // Independent internal mint readback checks both card serials/hashes again.
 if(token===0n){
  const metadata=await buildFirstBetaMetadata({registrationId:id,env,readRegistration:async()=>e});
  if(metadata.registrationId!==id||metadata.albumId!==e.albumId||metadata.copyNumber!==e.copyNumber)throw Error('ARENA_METADATA_MISMATCH');
 }
 return {registrationId:id,albumId:e.albumId,copyNumber:e.copyNumber,metadataUri:'https://ajine-nft-api.onrender.com/beta/block-radius-copy/'+id+'.json',existingTokenId:token.toString(),status:token===0n?'preflight_ready':'reconciliation_required',mintAuthorized:false};
 }finally{provider.destroy();}
}
