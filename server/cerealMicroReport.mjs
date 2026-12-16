import {readCerealMicroLedger} from './cerealMicroLedgerReport.mjs';
import pg from 'pg';
export async function readCerealMicro(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 await client.connect();
 await client.query('BEGIN READ ONLY');
 const {rows}=await client.query('SELECT album_id, registered_copies FROM ajine_private.cereal_micro_album_counts ORDER BY album_id');
 const albums=rows.map(r=>{const registeredCopies=Number(r.registered_copies);if(!Number.isSafeInteger(registeredCopies)||registeredCopies<0)throw Error('INVALID_COUNT');return {albumId:r.album_id,registeredCopies};});
 await client.query('COMMIT');
 return {ok:true,schemaVersion:'cereal.micro.v1',asOf:new Date().toISOString(),registeredCopies:albums.reduce((s,r)=>s+r.registeredCopies,0),albums};
 }finally{await client.end().catch(()=>{});}
}
export async function cerealMicroRoute(req,res,path,json){
 if(path!=='/api/public/cereal/micro'&&path!=='/api/public/cereal/micro/ledger')return false;
 const origin=process.env.AJINE_CEREAL_REPORT_ORIGIN;
 if(process.env.AJINE_CEREAL_REPORT_ENABLED!=='YES'||!origin){json(res,503,{ok:false});return true;}
 if(req.headers.origin&&req.headers.origin!==origin){json(res,403,{ok:false});return true;}
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Vary','Origin');
 if(req.method!=='GET'){json(res,405,{ok:false});return true;}
 try{json(res,200,await (path.endsWith('/ledger')?readCerealMicroLedger():readCerealMicro()));}catch{json(res,503,{ok:false});}
 return true;
}
