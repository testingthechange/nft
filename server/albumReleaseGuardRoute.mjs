import pg from "pg";
import {timingSafeEqual} from "node:crypto";
import {albumReleaseCheckoutGuard} from "./albumReleaseCheckoutGuard.mjs";
export async function albumReleaseGuardRoute(req,res,path,json,readJson){
 if(path!=="/api/album-release/internal/checkout-guard")return false;
 if(process.env.AJINE_ALBUM_RELEASE_GUARD_ENABLED!=="true"){json(res,404,{ok:false});return true;}
 if(req.method!=="POST"){json(res,405,{ok:false});return true;}
 const token=process.env.AJINE_ALBUM_RELEASE_GUARD_TOKEN||"";
 const expected=Buffer.from("Bearer "+token),supplied=Buffer.from(req.headers.authorization||"");
 if(token.length<32||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)){json(res,401,{ok:false});return true;}
 let db;
 try{
  const body=await readJson(req);
  if(!["begin","inspect"].includes(body?.action)||body.mode!=="arena"){json(res,400,{ok:false});return true;}
  const connectionString=process.env.AJINE_ALBUM_RELEASE_GUARD_DATABASE_URL;
  if(!connectionString)throw Error("DATABASE_REQUIRED");
  db=new pg.Client({connectionString,connectionTimeoutMillis:5000,statement_timeout:8000});
  await db.connect();
  const check=await db.query("SELECT current_database() AS name");
  if(check.rows[0]?.name!=="ajine_nft_postgres")throw Error("WRONG_DATABASE");
  const guarded=await albumReleaseCheckoutGuard(db,body);
  json(res,guarded?200:409,{ok:guarded,guarded});
 }catch(e){json(res,e.http||503,{ok:false,guarded:false});}
 finally{if(db)await db.end().catch(()=>{});}
 return true;
}
