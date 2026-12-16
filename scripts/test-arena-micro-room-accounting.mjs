import pg from 'pg';
import {readArenaMicroRoom} from '../server/readArenaMicroRoom.mjs';
import {postArenaMicroRoom} from '../server/arenaMicroRoomAccounting.mjs';
const share=process.argv[2];
if(!/^share_[0-9]+$/.test(share??'')||process.argv.length!==3)throw Error('USAGE: node scripts/test-arena-micro-room-accounting.mjs share_123');
if(!process.env.AJINE_CAMPAIGN_DATABASE_URL||!process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('DATABASE_URLS_REQUIRED');
const opts=connectionString=>({connectionString,connectionTimeoutMillis:5000,statement_timeout:15000});
const commercial=new pg.Client(opts(process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)),nft=new pg.Client(opts(process.env.AJINE_CAMPAIGN_DATABASE_URL));
try{await commercial.connect();await nft.connect();const room=await readArenaMicroRoom(commercial,'ALBUM-BETA-'+share);
 console.log(JSON.stringify(await postArenaMicroRoom(nft,{room,dryRun:true})));
}finally{await commercial.end().catch(()=>{});await nft.end().catch(()=>{});}
