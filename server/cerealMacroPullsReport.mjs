// Only aggregate counts are published. Never expose card serials or payment records.
const count=v=>{
 if ((typeof v!=='number'&&typeof v!=='string')||!/^\d+$/.test(String(v))) throw Error('INVALID_MACRO_COUNT');
 const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('INVALID_MACRO_COUNT');return n;
};
export function projectMacroPulls(rows){
 if(!Array.isArray(rows)||!rows.length)throw Error('MACRO_PULLS_UNAVAILABLE');
 const capacity=count(rows[0].capacity),seen=new Set();
 const tiers=rows.map(r=>{
  if(typeof r.rarity!=='string'||!r.rarity.trim()||seen.has(r.rarity)||count(r.capacity)!==capacity)throw Error('MACRO_TIER_INVALID');
  seen.add(r.rarity);
  const supply=count(r.supply),pulled=count(r.pulled);
  if(pulled>supply)throw Error('MACRO_OVERDRAW');
  return {rarity:r.rarity,supply,pulled,remaining:supply-pulled};
 });
 const total=tiers.reduce((n,r)=>n+r.supply,0),issued=tiers.reduce((n,r)=>n+r.pulled,0);
 if(capacity<1||total!==capacity||!Number.isSafeInteger(issued))throw Error('MACRO_UNRECONCILED');
 return {ok:true,edition:'GLOBAL-MACRO-I',schemaVersion:'cereal.macro.pulls.v1',capacity,total,issued,available:capacity-issued,tiers};
}
export async function readCerealMacroPulls(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  await db.connect();await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const report=projectMacroPulls((await db.query('SELECT * FROM ajine_private.cereal_macro_pulls_report')).rows);
  await db.query('COMMIT');return {...report,asOf:new Date().toISOString()};
 }finally{await db.end().catch(()=>{});}
}
