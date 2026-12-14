import pg from 'pg';

/** Read-only Cereal feed: actual Collection 1 double-entry journal lines. */
export async function readCerealCollection1LedgerTransactions(){
 const url=process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
 if(!url)throw Error('REPORT_NOT_CONFIGURED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
 try{
  await client.connect();
  await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
  const {rows}=await client.query(
   'SELECT transaction_id,line_number,event_key,event_type,account_code,'+
   'debit_units::text AS debit_units,credit_units::text AS credit_units,'+
   'collection_code,release_code,character_code,rarity_tier,serial_prefix,'+
   'first_serial,last_serial,card_serial_id,source_reference,occurred_at,recorded_at '+
   'FROM ajine_private.cereal_collection1_ledger_transactions '+
   'ORDER BY recorded_at,transaction_id,line_number'
  );
  const transactions=new Map();
  for(const row of rows){
   if(row.collection_code!=='STREET-PHARAOHS')throw Error('CEREAL_COLLECTION_SCOPE_VIOLATION');
   const debit=BigInt(row.debit_units),credit=BigInt(row.credit_units);
   if(debit<0n||credit<0n||(debit===0n)===(credit===0n))throw Error('INVALID_JOURNAL_LINE');
   const tx=transactions.get(row.transaction_id)??{transactionId:row.transaction_id,eventKey:row.event_key,eventType:row.event_type,lines:[],debits:0n,credits:0n};
   tx.lines.push({...row,debitUnits:debit.toString(),creditUnits:credit.toString()});
   tx.debits+=debit;tx.credits+=credit;transactions.set(row.transaction_id,tx);
  }
  const result=[...transactions.values()].map(tx=>{
   if(tx.debits!==tx.credits)throw Error('UNBALANCED_JOURNAL_TRANSACTION');
   return {transactionId:tx.transactionId,eventKey:tx.eventKey,eventType:tx.eventType,
    totalDebits:tx.debits.toString(),totalCredits:tx.credits.toString(),balanced:true,lines:tx.lines};
  });
  await client.query('COMMIT');
  return {ok:true,schemaVersion:'cereal.collection1.ledger.v1',collectionCode:'STREET-PHARAOHS',
   asOf:new Date().toISOString(),transactionCount:result.length,transactions:result};
 }finally{await client.end().catch(()=>{});}
}

export async function cerealCollection1LedgerRoute(req,res,path,json){
 if(path!=='/api/public/cereal/collection1/ledger')return false;
 const origin=process.env.AJINE_CEREAL_REPORT_ORIGIN;
 if(process.env.AJINE_CEREAL_REPORT_ENABLED!=='YES'||!origin){json(res,503,{ok:false});return true;}
 if(req.headers.origin&&req.headers.origin!==origin){json(res,403,{ok:false});return true;}
 res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
 if(req.method!=='GET'){json(res,405,{ok:false});return true;}
 try{json(res,200,await readCerealCollection1LedgerTransactions());}
 catch{json(res,503,{ok:false});}
 return true;
}
