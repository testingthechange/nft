import pg from 'pg';
import {readCerealMacroAccounting} from './cerealMacroAccountingReport.mjs';
import {readCerealMacroCharacters} from './cerealMacroCharacterReport.mjs';

export function reconcileMacro(rows, capacity) {
 const n = v => { const x=Number(v); if(v==null || !Number.isSafeInteger(x)||x<0) throw Error('INVALID_COUNT'); return x; };
 const tiers=rows.map(r=>({rarity:r.rarity_tier,root:n(r.root),injected:n(r.injected),reserved:n(r.reserved),distributed:n(r.distributed)}));
 const total=tiers.reduce((s,r)=>s+r.root+r.injected,0);
 if(total!==n(capacity)) throw Error('MACRO_UNRECONCILED');
 return {capacity:n(capacity),total,tiers};
}
export async function readCerealMacro(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
 await client.connect();
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const {rows:[edition]}=await client.query("SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'");
 const {rows}=await client.query(`SELECT s.rarity_tier,
 COALESCE(sum(s.lifetime_max_supply) FILTER(WHERE r.release_id IS NOT NULL),0) AS root,
 COALESCE(sum(s.lifetime_max_supply) FILTER(WHERE r.release_id IS NULL),0) AS injected,
 sum(s.reserved_count) AS reserved,sum(s.confirmed_count) AS distributed
 FROM ajine_private.mystery_release_supply s LEFT JOIN ajine_private.macro_root_releases r ON r.release_id=s.release_id
 WHERE s.edition_code='GLOBAL-MACRO-I' GROUP BY s.rarity_tier ORDER BY s.rarity_tier`);
 const report=reconcileMacro(rows,edition?.lifetime_max_supply);
 await client.query('COMMIT');
 return {ok:true,edition:'GLOBAL-MACRO-I',asOf:new Date().toISOString(),...report};
 }finally{await client.end().catch(()=>{});}
}
export async function cerealMacroRoute(req,res,path,json){
 const accounting=path==='/api/public/cereal/macro/ledger';
 const characters=path==='/api/public/cereal/macro/characters';
 if(!accounting&&!characters&&path!=='/api/public/cereal/macro')return false;
 const origin=process.env.AJINE_CEREAL_REPORT_ORIGIN;
 if(process.env.AJINE_CEREAL_REPORT_ENABLED!=='YES'||!origin){json(res,503,{ok:false});return true;}
 if(req.headers.origin && req.headers.origin!==origin){json(res,403,{ok:false});return true;}
 res.setHeader('Access-Control-Allow-Origin',origin);
 res.setHeader('Vary','Origin');
 if(req.method!=='GET'){json(res,405,{ok:false});return true;}
 try{json(res,200,await (accounting?readCerealMacroAccounting():characters?readCerealMacroCharacters():readCerealMacro()));}catch{json(res,503,{ok:false});}
 return true;
}
