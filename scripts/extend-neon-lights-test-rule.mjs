import pg from 'pg';
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL});
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_NEON_COPY2!=='YES')throw Error('CONFIRM_REQUIRED');
try{
 await db.connect();
 await db.query('BEGIN');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('DATABASE_MISMATCH');
 const rows=(await db.query('SELECT * FROM public."Album_Edition_Rules" WHERE album_id=$1 FOR UPDATE',['ALBUM-BETA-share_568240'])).rows;
 const r=rows[0];
 if(rows.length!==1||r.enabled!==true||r.rules_version!=='neon-lights-test-v1'||r.edition!=='Beta 1'||r.rarity!=='Common'||Number(r.start_copy)!==1||![1,2].includes(Number(r.end_copy))||Number(r.edition_quantity)!==Number(r.end_copy))throw Error('RULE_MISMATCH');
 if(apply&&Number(r.end_copy)===1){
 const u=await db.query('UPDATE public."Album_Edition_Rules" SET end_copy=2,edition_quantity=2 WHERE album_id=$1 AND rules_version=$2 AND end_copy=1',['ALBUM-BETA-share_568240','neon-lights-test-v1']);
 if(u.rowCount!==1)throw Error('UPDATE_MISMATCH');
 }
 await db.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({verified:true,apply,albumId:r.album_id,startCopy:1,endCopy:apply?2:Number(r.end_copy),targetEndCopy:2}));
}catch(e){await db.query('ROLLBACK').catch(()=>{});throw e;}finally{await db.end();}
