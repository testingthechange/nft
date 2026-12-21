import test from 'node:test';
import assert from 'node:assert/strict';
import {giveawayBridge} from '../server/arenaGiveawayBridge.mjs';

const token='x'.repeat(32);
const env={AJINE_RESERVED_ARENA_CLAIM_BRIDGE_TOKEN:token,AJINE_BETA_GIVEAWAY_CHECKOUT_ENABLED:'true',AJINE_AMOY_MINT_ENABLED:'false',AJINE_RESERVED_ARENA_ENTRY_ENABLED:'true',STRIPE_TEST_SECRET_KEY:'sk_test_fixture',AJINE_CAMPAIGN_DATABASE_URL:'fixture'};
const input={ownerRef:'user_Test',reservationId:'01234567-1234-1234-1234-123456789abc'};
async function run(action,options={},headers={authorization:'Bearer '+token}){
 let result;
 await giveawayBridge({headers,method:'POST'},null,'/api/internal/arena-beta-giveaway',
  (_,status,data)=>result={status,data},async()=>({...input,action}),
  {env,openDb:async()=>({end:async()=>{}}),...options});
 return result;
}
test('internal authentication and independent no-mint gate',async()=>{
 assert.equal((await run('ready',{},{})).status,401);
 assert.equal((await run('ready',{env:{...env,AJINE_AMOY_MINT_ENABLED:'true'}})).status,503);
 assert.equal((await run('issue')).status,400);
 assert.equal((await run('ready')).data.albumId,'ALBUM-BETA-share_899098');
});
test('different room cannot start checkout',async()=>{
 const openDb=async()=>({end:async()=>{},query:async q=>({rows:[q.includes('current_database')?{name:'ajine_nft_postgres'}:{room_id:'another'}]})});
 assert.equal((await run('checkout',{openDb})).status,409);
});
test('only matching free acceptance is returned without issuing ownership',async()=>{
 const receipt=async(_,i)=>({...i,kind:'free_acceptance',amountCents:0,paymentIntent:null,verified:true,copyNumber:5});
 const r=await run('complete',{receipt});
 assert.equal(r.status,200);
 assert.equal(r.data.issued,false);
 assert.equal(r.data.accepted,true);
 assert.equal((await run('complete',{receipt:async(...a)=>({...await receipt(...a),ownerRef:'user_Other'})})).status,409);
});
test('participant lookup requires internal delivery access and committed open awards',async()=>{
 assert.equal((await run('notices')).status,400);
 const config={...env,AJINE_PROJECT_GIVE_DELIVERY_ENABLED:'true',AJINE_DIRECTUS_PREPRINT_READ_ENABLED:'true',AJINE_COMMERCIAL_READONLY_DATABASE_URL:'db'};
 let sql,args;
 const openDb=async()=>({end:async()=>{},query:async(q,p)=>{sql=q;args=p;return {rows:[{ownerRef:'user_Test'}]};}});
 const r=await run('notices',{env:config,openDb});
 assert.equal(r.status,200);
 assert.equal(r.data.participants.length,1);
 assert.deepEqual(args,[r.data.roomId,'ALBUM-BETA-share_899098']);
 for(const term of ['SELECT DISTINCT','arena_reserved_drop_runs','arena_reserved_drop_awards',"r.state='claim_open'","p.state='reserved'",'t.claim_deadline>now()','t.price_cents=0'])assert.ok(sql.includes(term));
 assert.equal((await run('notices',{env:config,openDb},{})).status,401);
});
test('a full room alone does not open claims, and expiration closes them',async()=>{
 const {publicRoom}=await import('../server/arenaReservedEntry.mjs');
 const room={state:'entry_open',entered:10,entry_capacity:10,distribution_type:'giveaway',price_cents:0,room_price_cents:0,now:'2030-01-01',claim_deadline:'2030-01-02'};
 assert.equal(publicRoom(room).claimsOpen,false);
 room.state='claim_open';
 assert.equal(publicRoom(room).claimsOpen,true);
 assert.equal(publicRoom({...room,now:room.claim_deadline}).claimsOpen,false);
});
