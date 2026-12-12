import pg from 'pg';
import {writeSecondChanceAssignments} from './secondChanceAssignmentWriteback.mjs';
// Explicit caller only. No inventory mutation or mint confirmation here.
export async function verifySecondChanceAllocation(db,r){
 const result=await db.query(`SELECT reward.id::text AS reward_id, original.id::text AS original_id,
 reward.rarity_tier, reward.second_chance_id, reward.allocation_key
 FROM ajine_private.mystery_distribution_ledger reward
 JOIN ajine_private.mystery_distribution_ledger original ON original.id=reward.original_allocation_id
 JOIN ajine_private.mystery_release_supply supply ON supply.release_id=reward.release_id
 WHERE reward.second_chance_id=$1 AND reward.id::text=$2 AND original.id::text=$3
 AND reward.channel='special' AND original.channel='normal'
 AND reward.state='confirmed' AND original.state='confirmed'
 AND reward.confirmed_at IS NOT NULL AND original.confirmed_at IS NOT NULL
 AND nullif(btrim(reward.mint_evidence_ref),'') IS NOT NULL
 AND nullif(btrim(original.mint_evidence_ref),'') IS NOT NULL
 AND reward.registration_id=original.registration_id AND reward.album_id=original.album_id
 AND reward.copy_number=original.copy_number AND reward.rarity_tier=supply.rarity_tier
 AND reward.rarity_tier=$4 AND reward.allocation_key=$5`,
 [r.second_chance_id,r.reward_mystery_card_id,r.original_mystery_card_id,r.reward_rarity,r.macro_allocation_ref]);
 const a=result.rows[0];
 return result.rows.length===1&&a.reward_id===r.reward_mystery_card_id&&a.original_id===r.original_mystery_card_id&&a.rarity_tier===r.reward_rarity&&a.second_chance_id===r.second_chance_id&&a.allocation_key===r.macro_allocation_ref&&a.allocation_key==='second-chance:'+r.second_chance_id;
}
export async function returnConfirmedSecondChanceAssignments(input,{connectionString=process.env.AJINE_CAMPAIGN_DATABASE_URL,clientFactory=o=>new pg.Client(o),token,fetchImpl}={}){
 if(!connectionString)throw Error('CAMPAIGN_DB_REQUIRED');
 const db=clientFactory({connectionString,connectionTimeoutMillis:5000,statement_timeout:12000});
 await db.connect();
 try{
 await db.query('BEGIN READ ONLY');
 const name=await db.query('SELECT current_database() AS name');
 if(name.rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 return await writeSecondChanceAssignments(input,{token,fetchImpl,verifyAllocation:r=>verifySecondChanceAllocation(db,r)});
 }finally{await db.query('ROLLBACK').catch(()=>{});await db.end().catch(()=>{});}
}
