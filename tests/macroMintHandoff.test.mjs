import test from 'node:test';
import assert from 'node:assert/strict';
import {enqueueMacroMintHandoff} from '../server/macroMintHandoff.mjs';

function mock({dbName='ajine_nft_postgres',verified=true,existing=null}={}){
 const statements=[];
 let saved=existing;
 return {statements,async query(sql,args=[]){
  statements.push({sql,args});
  if(sql==='SELECT current_database() AS name')return {rows:[{name:dbName}]};
  if(sql.includes('JOIN ajine_private.album_arena_mint_attempts'))return {rows:verified?[{one:1}]:[]};
  if(sql.includes('INSERT INTO ajine_private.macro_original_mint_handoffs')){
   if(!saved)saved={album_id:args[1],copy_number:args[2],purchase_mode:args[3],state:'pending'};
   return {rows:[]};
  }
  if(sql.includes('FROM ajine_private.macro_original_mint_handoffs'))return {rows:saved?[saved]:[]};
  throw Error('UNEXPECTED_QUERY');
 }};
}
const request={registrationId:'44',albumId:'ALBUM-BETA-share_568240',copyNumber:'COPY-BETA-4',purchaseMode:'standard',env:{AJINE_MACRO_MINT_HANDOFF_ENABLED:'true'}};
test('requires explicit enable and valid identity',async()=>{
 const db=mock();
 assert.equal((await enqueueMacroMintHandoff(db,{...request,env:{}})).status,'disabled');
 assert.equal(db.statements.length,0);
 await assert.rejects(enqueueMacroMintHandoff(db,{...request,purchaseMode:'other'}),/INVALID_MACRO_HANDOFF/);
});
test('queues verified stored mint without touching supply or distribution',async()=>{
 const db=mock();const r=await enqueueMacroMintHandoff(db,request);
 assert.equal(r.status,'pending');assert.equal(r.inventoryChanged,false);
 assert.equal(r.deliveryAuthorized,false);
 assert.ok(db.statements.some(s=>s.sql.includes('ON CONFLICT (registration_id) DO NOTHING')));
 assert.ok(db.statements.every(s=>!s.sql.includes('mystery_release_supply')));
});
test('rejects unverified mint and wrong database',async()=>{
 await assert.rejects(enqueueMacroMintHandoff(mock({verified:false}),request),/MACRO_HANDOFF_VERIFIED_MINT_REQUIRED/);
 await assert.rejects(enqueueMacroMintHandoff(mock({dbName:'wrong'}),request),/NFT_DATABASE_MISMATCH/);
});
test('idempotent replay and prevents overwrite of identity',async()=>{
 const existing={album_id:request.albumId,copy_number:request.copyNumber,purchase_mode:'standard',state:'completed'};
 const r=await enqueueMacroMintHandoff(mock({existing}),request);
 assert.equal(r.status,'completed');
 await assert.rejects(enqueueMacroMintHandoff(mock({existing:{...existing,copy_number:'wrong'}}),request),/MACRO_HANDOFF_IDENTITY_CONFLICT/);
});
