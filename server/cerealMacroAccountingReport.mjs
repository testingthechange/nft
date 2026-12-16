// Public accounting summary: no transaction identifiers, serials, or source references.
export function reconcileMacroAccounting(journalRows,accountRows){
 const unit=v=>{if((typeof v!=='number'&&typeof v!=='string')||!/^\d+$/.test(String(v)))throw Error('INVALID_MACRO_UNITS');const n=Number(v);if(!Number.isSafeInteger(n)||n<0)throw Error('INVALID_MACRO_UNITS');return n;};
 const scopes=new Set(['collection1_serial_inventory','legacy_macro_supply']);
 const key=v=>{if(typeof v!=='string'||!v.trim())throw Error('INVALID_MACRO_ACCOUNT_LABEL');return v;};
 const seenJournal=new Set(),seenAccounts=new Set(),totals=new Map(),ledgerTotals=new Map();
 const add=(map,scope,d,c)=>{const old=map.get(scope)||[0,0];const next=[old[0]+d,old[1]+c];if(!next.every(Number.isSafeInteger))throw Error('INVALID_MACRO_TOTAL');map.set(scope,next);};
 const journal=journalRows.map(r=>{
  const scope=key(r.accounting_scope),event=key(r.event_type),transactions=unit(r.transactions),lines=unit(r.journal_lines),debits=unit(r.debits),credits=unit(r.credits);
  const id=JSON.stringify([scope,event]);
  if(!scopes.has(scope)||seenJournal.has(id)||r.balanced!==true||debits!==credits||transactions<1||lines<transactions*2||debits===0)throw Error('MACRO_JOURNAL_UNRECONCILED');
  seenJournal.add(id);add(totals,scope,debits,credits);
  return {scope,event,transactions,lines,debits,credits};
 });
 const accounts=accountRows.map(r=>{
  const scope=key(r.accounting_scope),collection=key(r.collection_code),account=key(r.account_code),debits=unit(r.debits),credits=unit(r.credits);
  const id=JSON.stringify([scope,collection,account]);
  if(!scopes.has(scope)||seenAccounts.has(id))throw Error('MACRO_LEDGER_UNRECONCILED');
  seenAccounts.add(id);add(ledgerTotals,scope,debits,credits);
  return {scope,collection,account,debits,credits};
 });
 if(!journal.length||totals.size!==ledgerTotals.size||[...totals].some(([scope,[d,c]])=>{const l=ledgerTotals.get(scope);return !l||l[0]!==d||l[1]!==c;}))throw Error('MACRO_LEDGER_UNRECONCILED');
 return {ok:true,schemaVersion:'cereal.macro.accounting.v1',balanced:true,journal,accounts};
}
export async function readCerealMacroAccounting(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const {default:pg}=await import('pg');
 const db=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  await db.connect();await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows:j}=await db.query('SELECT * FROM ajine_private.cereal_macro_journal_summary ORDER BY accounting_scope,event_type');
  const {rows:l}=await db.query('SELECT * FROM ajine_private.cereal_macro_ledger_summary ORDER BY accounting_scope,collection_code,account_code');
  const result=reconcileMacroAccounting(j,l);
  await db.query('COMMIT');return {...result,asOf:new Date().toISOString()};
 }finally{await db.end().catch(()=>{});}
}
