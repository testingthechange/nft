import pg from 'pg';
import {executeSerialDilutionRollback} from '../server/executeSerialDilutionRollback.mjs';
const requestId=Number(process.argv[2]);
if(process.argv.length!==3||!Number.isSafeInteger(requestId)||requestId<1||process.env.AJINE_CONFIRM_SERIAL_DILUTION_ROLLBACK!=='YES')throw Error('SERIAL_DILUTION_ROLLBACK_REQUIRES_SUBMITTED_REQUEST_ID_AND_CONFIRMATION');
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL||process.env.DATABASE_URL;
if(!url)throw Error('NFT_DATABASE_URL_REQUIRED');
const db=new pg.Client({connectionString:url,connectionTimeoutMillis:7000,statement_timeout:120000});
try{
 await db.connect();
 if((await db.query('SELECT current_database() AS n')).rows[0]?.n!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const result=await executeSerialDilutionRollback(db,{requestId});
 const after=(await db.query(`SELECT allocation_status,(SELECT count(*)::int FROM public."Dilution_Serial_Log" WHERE request_id=r.id) AS lines FROM public."AJINE_Macro_Allocation_Requests" r WHERE id=$1`,[requestId])).rows[0];
 if(after?.allocation_status!=='serial_submitted'||after.lines!==0)throw Error('SERIAL_DILUTION_ROLLBACK_READBACK_FAILED');
 console.log(JSON.stringify({...result,verified:true,committedLineageRows:after.lines,requestStatus:after.allocation_status}));
}finally{await db.end();}
