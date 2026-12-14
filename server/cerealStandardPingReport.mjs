import pg from 'pg';
export async function cerealStandardPingRoute(req,res,path,json){
 if(path!=='/api/public/cereal/standard-ping')return false;
 const origin=process.env.AJINE_CEREAL_REPORT_ORIGIN;
 if(process.env.AJINE_CEREAL_REPORT_ENABLED!=='YES'||!origin||!process.env.AJINE_CEREAL_REPORT_DATABASE_URL){json(res,503,{ok:false});return true;}
 if(req.headers.origin&&req.headers.origin!==origin){json(res,403,{ok:false});return true;}
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');res.setHeader('Cache-Control','no-store');
 if(req.method!=='GET'){json(res,405,{ok:false});return true;}
 const db=new pg.Client({connectionString:process.env.AJINE_CEREAL_REPORT_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 await db.connect();await db.query('BEGIN READ ONLY');
 const {rows}=await db.query('SELECT copy_number,recorded_at,requested,returned,package_preview_ready,nft_pushed,live_inventory_deduction,test_only FROM ajine_private.cereal_standard_gathering_ping ORDER BY recorded_at DESC LIMIT 20');
 await db.query('COMMIT');json(res,200,{ok:true,receipts:rows});
 }catch{json(res,503,{ok:false});}finally{await db.end().catch(()=>{});}
 return true;
}
