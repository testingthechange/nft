import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {generateKeyPairSync,randomUUID,verify} from 'node:crypto';
import sharp from 'sharp';
import {PGlite} from '@electric-sql/pglite';
import {accountQuery,stagePackage} from '../server/eslabPackage.mjs';
import {digest,verifyImage,albumBackImage} from '../server/eslabImages.mjs';
import {stageExportRequest} from '../server/pipeline2ExportRegistry.mjs';
import {readExportNftSlots} from '../server/exportGatheringNft.mjs';

test('reject bad headers, truncated content, wrong digest and unsafe SVG',async()=>{
  for(const format of ['png','webp','jpeg']){
    const bytes=await sharp({create:{width:40,height:40,channels:3,background:'blue'}}).toFormat(format).toBuffer();
    assert.equal((await verifyImage(bytes,digest(bytes))).mime,'image/'+format);
    const truncated=bytes.subarray(0,bytes.length/2);
    await assert.rejects(verifyImage(truncated,digest(truncated)));
    await assert.rejects(verifyImage(bytes,digest('other')));
  }
  const broken=Buffer.from([255,216,255]);
  await assert.rejects(verifyImage(broken,digest(broken)));
  await assert.rejects(albumBackImage('<svg><script/></svg>'));
});

test('registration, package commit, recovery, withdrawal and rollback',async t=>{
  const pg=new PGlite();
  t.after(()=>pg.close());
  const db={query:async(sql,args)=>{
    const res=await pg.query(sql.replace('current_database()',"'directus_h9v5'"),args);
    return {...res,rowCount:res.affectedRows};
  }};
  const run=f=>f(db);
  for(const name of ['pipeline2-export-requests','pipeline2-export-holding-room','eslab-prepare','eslab-prepare','eslab-history','eslab-history'])
    await pg.exec(await readFile(new URL('../scripts/'+name+'.sql',import.meta.url),'utf8'));
  const {privateKey,publicKey}=generateKeyPairSync('ed25519');
  const env={ESLAB_SIGNING_KEY_PEM:privateKey.export({type:'pkcs8',format:'pem'}).toString()};
  const b={request_id:randomUUID(),agreement_id:randomUUID(),registration_id:'48',record_id:42,copy_number:'COPY-BETA-14',
    user_id:'user_real',contract_address:'0x'+'a'.repeat(40),token_id:'9',network:'polygon-amoy',action:'accept'};
  const album='ALBUM-BETA-share_475784';
  const id={registration_id:b.registration_id,copy_number:b.copy_number,album_id:album};
  const url='https://block-7306-player.s3.us-west-1.amazonaws.com/storage/projects/475784/cover/cover/COVER/registered.png';
  const front=await sharp({create:{width:20,height:20,channels:3,background:'red'}}).png().toBuffer();
  const art=await verifyImage(front,digest(front));
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60"/></svg>';
  const back={...id,edition:'1',rarity:'Common',status:'registered',rules_version:'v1',design_template:'album',
    background_color_hex:'#222222',back_artwork:svg,artwork_sha256:digest(svg)};
  const payload={...id,schemaVersion:'ajine.permanent-mystery-artifact.v1',assigned:true,finalized:true,
    serial:'CARD-000000001',artwork_sha256:digest('pair'),front:art,back:art};
  const assignment={...id,assignment_ref:payload.serial,character_code:'A',rarity_tier:'Common',release_code:'R',
    artwork_pair_sha256:digest('pair'),front_sha256:art.sha256,back_sha256:art.sha256,assembly_status:'verified'};
  await pg.exec(`
    CREATE TABLE "Abum_Registration" AS SELECT 1 id,'48'::text registration_id,'${album}'::text album_id,
      'COPY-BETA-14'::text album_copy_number,'verified'::text registration_status,now() registration_date,'private'::text purchase_transaction_id;
    CREATE TABLE "NFT_Registry" AS SELECT 1 album_registration_link,'48'::text registration_id,'${b.contract_address}'::text contract_address,
      '9'::text token_id,'polygon-amoy'::text polygon_network,'${b.contract_address}'::text owner_wallet,
      'minted'::text mint_status,'0x${'f'.repeat(64)}'::text transaction_hash,'ipfs://bafy${'a'.repeat(45)}'::text metadata_url,now() mint_confirmation_date;
    ALTER TABLE "NFT_Registry" ADD UNIQUE (registration_id);
    CREATE TABLE player_manifests AS SELECT 10 id,'share_475784'::text share_id,'${url}'::text "coverUrl";
    CREATE TABLE ownership_records AS SELECT '0x${'f'.repeat(64)}'::text nft_mint_transaction_hash,
      '${b.contract_address}'::text "Wallet_Address_",42 id,10 manifest_record_id,'${url}'::text cover_url,'Album'::text album_title,'Artist'::text artist_name,
      'user_real'::text clerk_user_id,'BETA-48'::text copy_id,'BETA-14'::text copy_number,'share_475784'::text share_id,
      'beta_registered'::text ownership_status,false burned,'minted'::text "NFT_Status______",'verified'::text provenance_status,
      'polygon-amoy'::text "Chain___",'${b.contract_address}'::text nft_contract_address,9 "NFT_Token_ID__";
  `);
  for(const [table,row] of [['Album_Back_Registry',back],['Mystery_Card_Preview_Registry',assignment]]){
    const columns=Object.keys(row).map(k=>k+' text').join(',');
    await pg.exec('CREATE TABLE "'+table+'" ('+columns+')');
    await pg.query('INSERT INTO "'+table+'" SELECT * FROM jsonb_to_record($1) AS x('+columns+')',[JSON.stringify(row)]);
  }
  for(const [table,row] of [['ajine_album_back_projection',back],['ajine_mystery_preview_projection',payload]]){
    await pg.exec('CREATE TABLE '+table+' (ownership_record_id text,registration_id text,artwork_sha256 text,payload jsonb)');
    await pg.query('INSERT INTO '+table+' VALUES ($1,$2,$3,$4)',['42','48',row.artwork_sha256,JSON.stringify(row)]);
  }
  let badRead=false,offline=false;
  const read=async(body,r,include)=>{
    if(offline&&include)throw Error('art offline');
    if(badRead&&!include)throw Error('owner changed');
    return accountQuery(db,body,r,include);
  };
  const pinned=async()=>{
    if(offline)throw Error('metadata offline');
    return {registrationId:'48',albumId:album,copyNumber:b.copy_number,mysteryCard:{
      ...payload,serial:payload.serial,characterCode:'A',releaseCode:'R',rarity:'Common',
      pairSha256:payload.artwork_sha256,frontSha256:art.sha256,backSha256:art.sha256}};
  };
  let downloads=0,available=false;
  const fetcher=async(src,options)=>{
    assert.equal(src,url);
    assert.equal(options.redirect,'error');
    downloads++;
    return available?new Response(front):new Response(null,{status:404});
  };
  const prepare=(params=b)=>readExportNftSlots(params,(db,b,r,request,{mark})=>stagePackage(db,b,r,request,{env,read,pinned,fetcher,mark}),run);
  const log=async()=> (await pg.query('SELECT * FROM ajine_private.export_requests')).rows[0];
  const stored=async()=> (await pg.query('SELECT manifest FROM ajine_private.export_holding_room')).rows[0]?.manifest;
  assert.equal((await stageExportRequest(b,run)).packageStatus,'pending');
  assert.equal((await log()).ownership_record_id,'42');
  await assert.rejects(prepare());
  assert.equal(downloads,1);
  available=true;
  await pg.exec(`UPDATE player_manifests SET "coverUrl"='different'`);
  await assert.rejects(prepare());
  assert.equal(downloads,1);
  await pg.query('UPDATE player_manifests SET "coverUrl"=$1',[url]);
  await pg.query('INSERT INTO ajine_private.eslab_album_fronts VALUES ($1,$2,$3,$4,$5,now())',[album,'10',digest(url),digest('wrong'),front]);
  await assert.rejects(prepare());
  await pg.query('UPDATE ajine_private.eslab_album_fronts SET artwork_sha256=$1',[digest(front)]);
  await assert.rejects(prepare({...b,user_id:'user_other'}));
  await assert.rejects(prepare({...b,record_id:43}));
  await assert.rejects(prepare({...b,agreement_id:randomUUID()}));
  await pg.exec("UPDATE ownership_records SET cover_url='different'");
  await assert.rejects(prepare());
  await pg.query('UPDATE ownership_records SET cover_url=$1',[url]);
  await pg.exec(`UPDATE "Mystery_Card_Preview_Registry" SET assignment_ref='other'`);
  await assert.rejects(prepare());
  await pg.query('UPDATE "Mystery_Card_Preview_Registry" SET assignment_ref=$1',[payload.serial]);
  badRead=true;
  await assert.rejects(prepare(),/owner changed/);
  assert.equal((await log()).package_status,'pending');
  assert.equal(await stored(),undefined);
  badRead=false;
  const history=async()=> (await pg.query('SELECT * FROM ajine_private.eslab_export_history')).rows[0];
  const requested=await history();
  assert.equal(requested.export_id,b.request_id);
  assert.equal(requested.exported_at,null);
  assert.equal(requested.prepared_at,null);
  await pg.exec('DELETE FROM "NFT_Registry"');
  await pg.exec('DELETE FROM ajine_private.eslab_album_fronts');
  const recover=(owner=b.contract_address)=>readExportNftSlots(b,
    (db,b,r,request,{mark})=>stagePackage(db,b,r,request,{env,read,pinned,fetcher,mark}),run,
    {read,proof:async(body,r,tx)=>{
      assert.equal(tx,'0x'+'f'.repeat(64));
      assert.equal(r.album_id,album);
      return {owner,uri:'ipfs://bafy'+'a'.repeat(45),confirmedAt:new Date()};
    }});
  const warning=t.mock.method(console,'warn',()=>{});
  await assert.rejects(recover('0x'+'b'.repeat(40)),/EXPORT_MINT_PROOF_HELD/);
  assert.deepEqual(warning.mock.calls.at(-1).arguments,['AJINE_ESLAB_PREPARE_HELD',
    JSON.stringify({request_id:b.request_id,stage:'account_wallet',reason:'held'})]);
  warning.mock.restore();
  await pg.exec('UPDATE ownership_records SET burned=true');
  await assert.rejects(recover());
  await pg.exec('UPDATE ownership_records SET burned=false');
  await pg.exec(`UPDATE "Album_Back_Registry" SET status='held'`);
  await assert.rejects(recover());
  assert.equal((await pg.query('SELECT * FROM "NFT_Registry"')).rows.length,0);
  await pg.exec(`UPDATE "Album_Back_Registry" SET status='registered'`);
  await pg.exec(`INSERT INTO "NFT_Registry" (registration_id,transaction_hash)
    VALUES ('other','0x${'f'.repeat(64)}')`);
  await assert.rejects(recover(),/EXPORT_MINT_PROOF_HELD/);
  assert.equal((await history()).status,'pending');
  assert.equal(await stored(),undefined);
  await pg.exec('DELETE FROM "NFT_Registry"');
  assert.equal((await pg.query('SELECT * FROM ajine_private.eslab_album_fronts')).rows.length,0);
  const receipt=await recover();
  const savedCover=(await pg.query('SELECT * FROM ajine_private.eslab_album_fronts')).rows[0];
  assert.equal(savedCover.source_sha256,digest(url));
  assert.equal(savedCover.artwork_sha256,digest(front));
  assert.deepEqual(Buffer.from(savedCover.artwork),front);
  const count=downloads;
  available=false;
  assert.equal((await pg.query('SELECT * FROM "NFT_Registry"')).rows.length,1);
  const row=await log(),manifest=await stored(),s=manifest.eslab;
  assert.equal(manifest.exportId,requested.export_id);
  assert.equal(manifest.requestedAt,requested.requested_at.toISOString());
  assert.ok((await history()).prepared_at);
  assert.equal((await history()).exported_at,null);
  assert.equal(row.package_status,'ready');
  assert.equal(row.package_sha256,receipt.sha256);
  assert.equal(receipt.deliveryEnabled,false);
  assert.equal(manifest.fileName,b.request_id+'.brx');
  assert.equal(manifest.releaseEnabled,false);
  assert.ok(verify(null,Buffer.from(s.file),publicKey,Buffer.from(s.signature,'base64')));
  assert.ok(!s.file.includes('private')&&!s.file.includes('user_real'));
  const p=JSON.parse(s.file);
  assert.ok([p.albumFront,p.albumBack,p.mystery.front,p.mystery.back].every(i=>i.base64));
  offline=true;
  assert.equal((await stageExportRequest({...b,request_id:randomUUID()},run)).requestId,b.request_id);
  assert.deepEqual(await prepare(),receipt);
  assert.equal(downloads,count);
  assert.deepEqual(await stored(),manifest);
  await pg.exec('UPDATE ownership_records SET burned=true');
  assert.equal((await history()).export_id,b.request_id);
  assert.equal((await history()).status,'ready');
  await assert.rejects(prepare());
  await pg.exec('UPDATE ownership_records SET burned=false');
  await pg.exec("UPDATE ajine_private.export_holding_room SET manifest=jsonb_set(manifest,'{eslab,file}',to_jsonb('changed'::text))");
  await assert.rejects(prepare());
  await stageExportRequest({...b,action:'withdraw'},run);
  assert.equal((await log()).package_status,'withdrawn');
  await assert.rejects(prepare());
});

test('account cover restricts project, host, path and download size',async()=>{
  const {fetchCover}=await import('../server/eslabAccountCover.mjs');
  const album='ALBUM-BETA-share_930655';
  const base='https://block-7306-player.s3.us-west-1.amazonaws.com/storage/projects/930655/cover/';
  let calls=0;
  const get=async()=>{ calls++; return new Response('data'); };
  for(const url of [base+'../x',base+'%2e%2e/x',base+'x?y',base+'a#b',base+'x\\y',
    base.replace('930655','999')+'x',base.replace('.com/','.com.example.org/')+'x']){
    await assert.rejects(fetchCover(album,url,get),/COVER_HELD/);
  }
  assert.equal(calls,0);
  for(const response of [new Response('x',{headers:{'content-length':'2'}}),
    new Response(new Uint8Array(2250001)),new Response(null,{status:302})]){
    await assert.rejects(fetchCover(album,base+'art.png',async()=>response),/COVER_HELD/);
  }
});
