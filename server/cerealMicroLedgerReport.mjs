const number=(raw)=>{
 if((typeof raw!=='number'&&typeof raw!=='string')||!/^\d+$/.test(String(raw)))throw Error('MICRO_LEDGER_INVALID_UNITS');
 const n=Number(raw);if(!Number.isSafeInteger(n)||n<0)throw Error('MICRO_LEDGER_INVALID_UNITS');return n;
};
const names=['edition_supply','available','reserved','issued','held'];
export function projectCerealMicroLedger(rows){
 const albums=rows.map(row=>{
  const quantity=number(row.edition_quantity),available=number(row.available_copies),reserved=number(row.reserved_copies),issued=number(row.issued_copies),held=number(row.held_copies),debits=number(row.total_debits),credits=number(row.total_credits),legacyBetaCopies=number(row.legacy_beta_copies);
  if(row.balanced!==true||quantity!==available+reserved+issued+held||debits!==credits||legacyBetaCopies>issued||!Array.isArray(row.accounts)||typeof row.album_id!=='string'||!row.album_id||typeof row.album_title!=='string'||!row.album_title)throw Error('MICRO_LEDGER_NOT_RECONCILED');
  const seen=new Map();
  for(const a of row.accounts){
   if(!names.includes(a.account)||seen.has(a.account))throw Error('MICRO_LEDGER_ACCOUNT_INVALID');
   seen.set(a.account,{account:a.account,debits:number(a.debits),credits:number(a.credits)});
  }
  const accounts=names.map(account=>seen.get(account)??{account,debits:0,credits:0});
  const expected={edition_supply:quantity,available,reserved,issued,held};
  if(accounts.some(a=>(a.account==='edition_supply'?a.credits-a.debits:a.debits-a.credits)!==expected[a.account])||accounts.reduce((s,a)=>s+a.debits,0)!==debits||accounts.reduce((s,a)=>s+a.credits,0)!==credits)throw Error('MICRO_LEDGER_ACCOUNT_MISMATCH');
  const asOf=new Date(row.as_of).toISOString();
  // Older installed views remain readable; never guess the generator color.
  const backsideColor=typeof row.backside_color==='string'&&/^#[0-9a-f]{6}$/i.test(row.backside_color)?row.backside_color.toUpperCase():null;
  // Optional until the existing reporting view has been upgraded. Never infer burns from issued balance.
  let editionBurned=null,earlyBurned=null;
  if(row.edition_burned_copies!=null&&row.early_burned_copies!=null){
   editionBurned=number(row.edition_burned_copies);earlyBurned=number(row.early_burned_copies);
   if(editionBurned>issued||earlyBurned>editionBurned||earlyBurned>Math.min(20,quantity))throw Error('MICRO_BURN_COUNT_MISMATCH');
  }
  return {albumId:row.album_id,albumTitle:row.album_title,edition:number(row.edition_number),quantity,available,reserved,issued,held,legacyBetaCopies,backsideColor,editionBurned,earlyBurned,asOf,debits,credits,journalEntries:number(row.journal_entries),ledgerPostings:number(row.ledger_postings),balanced:true,accounts};
 });
 return {ok:true,schemaVersion:'cereal.micro.ledger.v1',albums};
}
export async function readCerealMicroLedger(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  await db.connect();await db.query('BEGIN READ ONLY');
  const {rows}=await db.query('SELECT * FROM ajine_private.cereal_micro_ledger_report ORDER BY album_title,edition_number');
  const result=projectCerealMicroLedger(rows);await db.query('COMMIT');return result;
 }finally{await db.end().catch(()=>{});}
}
