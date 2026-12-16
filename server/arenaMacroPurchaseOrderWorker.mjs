import pg from 'pg';
import {readSealedArenaPurchaseOrder} from './readSealedArenaPurchaseOrder.mjs';
import {stageArenaMacroPurchaseOrder} from './stageArenaMacroPurchaseOrder.mjs';

// Off by default and scoped to one explicitly approved sandbox share.
// Poll the commercial worker's durable sealed PO. No public API or drop dispatch.
export function startArenaMacroPurchaseOrderWorker(env=process.env){
 const share=env.AJINE_ARENA_MACRO_PO_SHARE;
 if(env.AJINE_ARENA_MACRO_PO_ENABLED!=='true'||!/^share_[0-9]+$/.test(share??'')||!env.AJINE_COMMERCIAL_READONLY_DATABASE_URL||!env.AJINE_CAMPAIGN_DATABASE_URL||String(env.AJINE_ARENA_SECOND_CHANCE_SECRET??'').length<32)return;
 const opts=connectionString=>({connectionString,connectionTimeoutMillis:5000,statement_timeout:60000});
 let busy=false,done=false;
 async function tick(){
  if(busy||done)return;
  busy=true;let c,db;
  try{
   c=new pg.Client(opts(env.AJINE_COMMERCIAL_READONLY_DATABASE_URL));await c.connect();
   const source=await readSealedArenaPurchaseOrder(c,share);
   if(!source)return;
   db=new pg.Client(opts(env.AJINE_CAMPAIGN_DATABASE_URL));await db.connect();
   const result=await stageArenaMacroPurchaseOrder(db,{source,secret:env.AJINE_ARENA_SECOND_CHANCE_SECRET,apply:true,env});
   done=result.receiptCommitted===true;
   console.info('ARENA_MACRO_PO_STAGE',JSON.stringify(result));
  }catch(e){console.warn('ARENA_MACRO_PO_HELD',/^[A-Z][A-Z0-9_]{2,100}$/.test(e?.message??'')?e.message:'UNCLASSIFIED');}
  finally{if(c)await c.end().catch(()=>{});if(db)await db.end().catch(()=>{});busy=false;}
 }
 void tick();
 const timer=setInterval(()=>void tick(),15000);timer.unref();
 return ()=>clearInterval(timer);
}
