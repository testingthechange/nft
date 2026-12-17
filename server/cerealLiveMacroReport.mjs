// A separate read-only projection from the official physical serial inventory.
// Never add the legacy budget's simulated dilution/issuance to this universe.
const value=(v,signed=false)=>{
 if((typeof v!=="number"&&typeof v!=="string")||!/^[-]?\d+$/.test(String(v)))throw Error("INVALID_MACRO_COUNT");
 const n=Number(v);
 if(!Number.isSafeInteger(n)||(!signed&&n<0))throw Error("INVALID_MACRO_COUNT");
 return n;
};

export function projectLiveMacro(rows,capacity){
 const total=value(capacity);
 if(!total||!Array.isArray(rows)||!rows.length)throw Error("MACRO_INVENTORY_NOT_VERIFIED");
 const seen=new Set();
 let openingTotal=0,conversionTotal=0;
 const tiers=rows.map(row=>{
  const rarity=row.rarity_tier;
  if(typeof rarity!=="string"||!rarity.trim()||seen.has(rarity))throw Error("MACRO_RARITY_INVALID");
  seen.add(rarity);
  const opening=value(row.opening),conversion=value(row.conversion,true),
   pulled=value(row.pulled),remaining=value(row.remaining),supply=opening+conversion;
  if(value(row.invalid_lines)!==0||value(row.opening_equity)!==opening||
     value(row.printed)!==pulled||!Number.isSafeInteger(supply)||supply<0||
     pulled+remaining!==supply)throw Error("MACRO_RARITY_UNRECONCILED");
  openingTotal+=opening;conversionTotal+=conversion;
  return {rarity,supply,pulled,remaining};
 });
 const pulled=tiers.reduce((n,t)=>n+t.pulled,0);
 const available=tiers.reduce((n,t)=>n+t.remaining,0);
 if(openingTotal!==total||conversionTotal!==0||
    tiers.reduce((n,t)=>n+t.supply,0)!==total||pulled+available!==total)throw Error("MACRO_EDITION_UNRECONCILED");
 return {ok:true,schemaVersion:"cereal.macro.live.v1",edition:"GLOBAL-MACRO-I",source:"official-serial-inventory",capacity:total,pulled,available,tiers};
}

export async function readCerealLiveMacro(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error("REPORT_NOT_CONFIGURED");
 const {default:pg}=await import("pg");
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  await db.connect();
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  const {rows:[edition]}=await db.query("SELECT lifetime_max_supply FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I'");
  const {rows}=await db.query("SELECT * FROM ajine_private.cereal_macro_live_rarity_report ORDER BY rarity_tier");
  const report=projectLiveMacro(rows,edition?.lifetime_max_supply);
  await db.query("COMMIT");
  return {...report,asOf:new Date().toISOString()};
 }finally{await db.end().catch(()=>{});}
}
