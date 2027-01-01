import {giveawayBridge} from './arenaGiveawayBridge.mjs';
import {arenaReservedClaimBridge} from './arenaReservedClaimBridge.mjs';
import {startReservedArenaDropWorker} from './arenaReservedDropWorker.mjs';
import {arenaReservedEntryRoute} from './arenaReservedEntry.mjs';
import {arenaRoomReservationActionRoute,startArenaRoomReservationWorker} from './arenaRoomReservationAction.mjs';
import {arenaStandardCheckoutRoute} from './arenaStandardCheckoutRoute.mjs';
import {cerealMicroRoute} from './cerealMicroReport.mjs';
import {cerealMacroRoute} from './cerealMacroReport.mjs';
import {cerealStandardPingRoute} from './cerealStandardPingReport.mjs';
import {cerealCollection1LedgerRoute} from './cerealCollection1LedgerReport.mjs';
import {startVerifiedMacroOriginalWorker} from './macroVerifiedStartup.mjs';
import {albumReleaseGuardRoute} from './albumReleaseGuardRoute.mjs';
import {readAlbumReleasePolicy} from './albumReleasePolicyRead.mjs';
import {writeAlbumArenaClosure} from './albumArenaClosureWriter.mjs';
import {provenanceGateway} from './provenanceGateway.mjs';
import {startAlbumReleaseOutboundSync} from './albumReleaseOutboundSync.mjs';
import {startCommercialReleaseModeMirror} from './commercialReleaseModeMirror.mjs';
import {startAlbumArenaJsonSync} from './albumArenaJsonSync.mjs';
import {readAlbumArenaSchedule} from './albumArenaScheduleRead.mjs';
import {readArenaMacroRoomReady} from './arenaMacroPoHandoff.mjs';
import {readAlbumArenaPublicCopy} from './albumArenaPublicCopyRead.mjs';
import {skinMarket} from './skinMarketplaceLab.mjs';
import { issueSkinPin, verifySkinPin, readSkinSession, revokeSkinSession } from './skinPinVerification.mjs';
import {decodePipeline3Customer} from './pipeline3CustomerReceiver.mjs';
import {marketplaceEmailReadiness,sendMarketplaceEmail,buildMarketplaceTestEmail} from "./marketplaceResend.mjs";
import {readDropIntake} from "./arenaDropIntake.mjs";
import {readArenaOwnedCards} from "./arenaOwnedCards.mjs";
import {startAlbumStandardMintWorker} from './albumStandardMintWorker.mjs';
import {startAlbumArenaMintWorker} from './albumArenaMintWorker.mjs';
import {startArenaMacroPurchaseOrderWorker} from './arenaMacroPurchaseOrderWorker.mjs';
import {startArenaScheduledManufacturing} from "./arenaScheduledManufacturing.mjs";
import {syncCampaign} from './arenaCampaignSync.mjs';
import { readArenaCampaign } from './arenaCampaignRead.mjs';
import {validateNftScan} from './publicNftScanner.mjs';
import { timingSafeEqual } from 'node:crypto';
import { registerEncryptedCustomer, resolveRegisteredSkinCustomer } from './encryptedCustomerRegistration.mjs';
import { runFirstBetaMint, recoverFirstBetaReturn , recoverVerifiedBetaReturn} from './nftBetaMintExecution.mjs';
import { buildFirstBetaMetadata } from './nftBetaMetadataEndpoint.mjs';
import { checkBlockRadiusPreMint } from './nftBetaPreMintCheck.mjs';
import { assemblePipeline1OwnershipReturn } from './pipeline1ConsolidatedReturn.mjs';
import { pingPipeline2RegistrationDirectus } from './pipeline2RegistrationDirectusPing.mjs';
import { pipeline2ConnectionEnabled, validatePipeline2Handshake } from './pipeline2Connection.mjs';
import { inspectCharacterLibrary } from './inspectCharacterLibrary.mjs';
import { inspectLayerTwoLiveConnection } from './inspectLayerTwoLiveConnection.mjs';
import { inspectCommercialDirectusConnection } from './commercialDirectusConnection.mjs';
import { inspectCommercialRegistrationEvidence } from './commercialRegistrationEvidence.mjs';
import { readCommercialPreprintRegistration } from './nftCommercialPreprintEvidence.mjs';
import { previewRegistration } from './registrationPreview.mjs';
import { MOCK_JSON_PATH, inspectMockJson } from './mockRegistrationJson.mjs';
import { buildNftGatheringBoard } from './nftGatheringBoard.mjs';
import { validateConfirmedRegistrationJson } from './confirmedRegistrationContract.mjs';
import { BETA_SIGNAL_PATH, betaSignalCors, validateBetaSignal, completeBetaRegistrationPreview } from './betaRegistrationSignal.mjs';
import { createServer } from 'node:http';
import { readPolygonAmoyStatus } from './polygonAmoy.mjs';
import { pingMyCollectionReturn } from './nftMyCollectionSlotPing.mjs';
import { pingNftPipeline } from '../scripts/ping-nft-pipeline.mjs';

// Dedicated private-token API service. The public Vite website remains a Render Static Site.
const PORT = Number(process.env.PORT || 3000);
const DIRECTUS_URL = 'https://directus-on-nft.onrender.com';
const TOKEN = process.env.AJINE_DIRECTUS_TOKEN;
const PREVIEW_ENABLED = process.env.AJINE_REGISTRATION_PREVIEW_ENABLED === 'true';
const PREVIEW_TOKEN = process.env.AJINE_REGISTRATION_PREVIEW_TOKEN;
const BETA_SIGNAL_ENABLED = process.env.AJINE_BETA_REGISTRATION_SIGNAL_ENABLED === 'true';
const MOCK_JSON_ENABLED = process.env.AJINE_REGISTRATION_MOCK_JSON_ENABLED === 'true';
// Transport-only verified contract inspection; no customer data is persisted.
const INTAKE_INSPECT_ENABLED = process.env.AJINE_REGISTRATION_INTAKE_INSPECT_ENABLED === 'true';

function json(res, code, payload) {
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(JSON.stringify(payload));
}

async function checkDirectus() {
  if (!TOKEN) return { connected: false, reason: 'not_configured' };
  try {
    const response = await fetch(DIRECTUS_URL + '/users/me?fields=id', {
      headers: { Authorization: 'Bearer ' + TOKEN },
      signal: AbortSignal.timeout(7000),
    });
    return response.ok ? { connected: true } : { connected: false, reason: 'unavailable' };
  } catch {
    return { connected: false, reason: 'unavailable' };
  }
}

function authorized(req) {
  if (!PREVIEW_TOKEN || PREVIEW_TOKEN.length < 32) return false;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return false;
  const supplied = Buffer.from(header.slice(7));
  const expected = Buffer.from(PREVIEW_TOKEN);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
async function readJson(req) {
  if (!String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json')) {
    const e = Error('unsupported_media_type'); e.http = 415; throw e;
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 16384) { const e = Error('payload_too_large'); e.http = 413; throw e; }
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
  catch { const e = Error('invalid_json'); e.http = 400; throw e; }
}
createServer(async (req, res) => {
  // Minimal intake trace: no headers, body, tokens, or customer identifiers.
  const isRegistrationInspect = req.method === 'POST' &&
    new URL(req.url, 'http://localhost').pathname === '/api/integrations/registration/inspect';
  if (isRegistrationInspect) {
    console.info('AJINE_NFT_INTAKE_REQUEST', JSON.stringify({route:'registration.inspect',stage:'received'}));
    const originalWriteHead = res.writeHead.bind(res);
    res.writeHead = function(statusCode, ...args) {
      console.info('AJINE_NFT_INTAKE_REQUEST', JSON.stringify({route:'registration.inspect',stage:'response',httpStatus:statusCode}));
      return originalWriteHead(statusCode, ...args);
    };
  }
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if(await giveawayBridge(req,res,path,json,readJson))return;
    if(await arenaReservedClaimBridge(req,res,path,json,readJson))return;
    if(await arenaReservedEntryRoute(req,res,path,json,readJson))return;
    if(await arenaRoomReservationActionRoute(req,res,path,json,readJson))return;
    if(await arenaStandardCheckoutRoute(req,res,path,json,readJson))return;
    if(await cerealMicroRoute(req,res,path,json))return;
    if(await cerealMacroRoute(req,res,path,json))return;
    if(await cerealCollection1LedgerRoute(req,res,path,json))return;
    if(await cerealStandardPingRoute(req,res,path,json))return;
    if(await albumReleaseGuardRoute(req,res,path,json,readJson))return;
    if(path==='/api/skin/test/market'){
      const origin=process.env.AJINE_SKIN_TEST_ORIGIN;
      if(!origin||req.headers.origin!==origin){json(res,403,{ok:false});return;}
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
      if(req.method!=='POST'){json(res,405,{ok:false});return;}
      try{
        const session=await readSkinSession(String(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1]);
        if(!session){json(res,401,{ok:false});return;}
        const result=await skinMarket(session.accountId,await readJson(req));
        json(res,200,{ok:true,...result});
      }catch(e){json(res,e.http||(/^INVALID_/.test(e.message)?400:503),{ok:false});}
      return;
    }
    if(await provenanceGateway(req,res,path,json,readJson))return;
    if (path === '/api/skin/test/session' || path === '/api/skin/test/logout') {
      const origin=process.env.AJINE_SKIN_TEST_ORIGIN;
      if(!origin||req.headers.origin!==origin){json(res,403,{ok:false});return;}
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
      if(req.method!=='POST'){json(res,405,{ok:false});return;}
      const token=String(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1];
      if(!token){json(res,401,{ok:false});return;}
      try{
        if(path.endsWith('/logout')){await revokeSkinSession(token);json(res,200,{ok:true});return;}
        const session=await readSkinSession(token);
        if(!session){json(res,401,{ok:false});return;}
        json(res,200,{ok:true,...session});
      }catch{json(res,503,{ok:false});}
      return;
    }
    if (path === '/api/skin/test/account-match' || path === '/api/skin/test/send-confirmation' || path === '/api/skin/test/verify-pin') {
      // Operator-only lab lookup; never enable public email-to-name discovery.
      const origin=process.env.AJINE_SKIN_TEST_ORIGIN;
      if(!origin || req.headers.origin!==origin){json(res,403,{ok:false});return;}
      res.setHeader('Access-Control-Allow-Origin',origin);
      res.setHeader('Vary','Origin');
      res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
      res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
      if(req.method==='OPTIONS'){res.writeHead(204);res.end();return;}
      if(req.method!=='POST'){json(res,405,{ok:false});return;}
      const expected=Buffer.from(process.env.AJINE_SKIN_TEST_TOKEN||'');
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const bearer=Buffer.from('Bearer '+expected.toString());
      if(expected.length<32||supplied.length!==bearer.length||!timingSafeEqual(supplied,bearer)){json(res,401,{ok:false});return;}
      try {
        const body=await readJson(req);
        if(path === '/api/skin/test/verify-pin'){
          const result=await verifySkinPin(body.challengeId,body.code);
          json(res,result.status,{ok:result.status===200,sessionToken:result.sessionToken,accountId:result.accountId});return;
        }
        if(path === '/api/skin/test/send-confirmation'){
          const result=await issueSkinPin(body.email);
          json(res,result.status,{ok:result.status===200,challengeId:result.challengeId});return;
        }
        const customer=await resolveRegisteredSkinCustomer(body.email);
        if(!customer){json(res,404,{ok:false});return;}
        json(res,200,{ok:true,firstName:customer.firstName,lastName:customer.lastName});
      } catch {json(res,503,{ok:false});}
      return;
    }
    if (path === '/api/marketplace/email/test') {
      // Explicit operator-only test; NEVER accepts recipient, subject, or body from client.
      // This endpoint cannot be used to send bid/listing mail from the synthetic UI.
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const token=process.env.AJINE_MARKETPLACE_EMAIL_OPERATOR_TOKEN||'';
      const hdr=String(req.headers.authorization||'');
      const provided=Buffer.from(hdr.startsWith('Bearer ')?hdr.slice(7):'');
      const expected=Buffer.from(token);
      if(expected.length<32||provided.length!==expected.length||!timingSafeEqual(provided,expected)){
       json(res,401,{ok:false,error:'unauthorized'});return;
      }
      const checks=marketplaceEmailReadiness();
      if(!checks.enabled||!checks.apiKeyPresent||!checks.fromConfigured||!checks.testRecipientConfigured){
       json(res,503,{ok:false,error:'marketplace_email_not_configured',
        checks:{enabled:checks.enabled,apiKeyPresent:checks.apiKeyPresent,fromConfigured:checks.fromConfigured,testRecipientConfigured:checks.testRecipientConfigured}});
       return;
      }
      // Single deterministic event ID protects against retries and accidental repeat sends.
      // Change TEST_EVENT_ID deliberately for a new test message.
      const eventId=process.env.AJINE_MARKETPLACE_EMAIL_TEST_EVENT_ID;
      if(typeof eventId!=='string'||!/^test-[a-zA-Z0-9_-]{6,80}$/.test(eventId)){
       json(res,503,{ok:false,error:'test_event_id_missing'});return;
      }
      try{
       const {subject,body}=buildMarketplaceTestEmail();
       const result=await sendMarketplaceEmail({recipient:process.env.AJINE_MARKETPLACE_EMAIL_TEST_TO,
        subject,body,noticeId:eventId});
       json(res,200,{ok:true,providerAccepted:result.accepted,providerId:result.providerId});
      }catch(e){
       console.warn('MARKETPLACE_EMAIL_TEST_FAILED',String(e.message).slice(0,90));
       json(res,503,{ok:false,error:'marketplace_email_test_failed'});
      }
      return;
    }
    if (path === '/api/album-release/internal/save-probe') {
      console.info('ALBUM_SAVE_PROBE_RECEIVED');
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const key=process.env.AJINE_ALBUM_ARENA_SCHEDULE_TOKEN||'';
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const expected=Buffer.from('Bearer '+key);
      if(key.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){console.warn('ALBUM_SAVE_PROBE_UNAUTHORIZED');json(res,401,{ok:false,error:'unauthorized'});return;}
      try{
        const packet=await readJson(req);
        console.info('ALBUM_SAVE_PROBE_AUTHENTICATED',JSON.stringify({share:typeof packet.share==='string'&&/^share_[0-9]{1,20}$/.test(packet.share)?packet.share:null,manifestId:typeof packet.manifestId==='string'&&/^pub_[a-f0-9]{12}$/.test(packet.manifestId)?packet.manifestId:null}));
        const policy=await readAlbumReleasePolicy(packet.share,{token:TOKEN});
        if(policy.manifest_id!==packet.manifestId) {console.warn('ALBUM_SAVE_PROBE_MANIFEST_MISMATCH');json(res,409,{ok:false,error:'manifest_mismatch'});return;}
        const token=process.env.AJINE_COMMERCIAL_ARENA_TOKEN;
        if(!token)throw Error('COMMERCIAL_TOKEN_REQUIRED');
        const url=new URL('https://directus-otul.onrender.com/items/AJINE_Album_Arena_Rooms');
        url.search=new URLSearchParams({'filter[album_id][_eq]':policy.album_id,fields:'album_id',limit:'1'}).toString();
        const response=await fetch(url,{headers:{Authorization:'Bearer '+token,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(15000)});
        if(!response.ok){console.warn('ALBUM_SAVE_PROBE_UPSTREAM_FAILED',response.status);json(res,502,{ok:false,error:'commercial_probe_failed',upstreamStatus:response.status});return;}
        const result=await response.json();
        if(!Array.isArray(result.data))throw Error('INVALID_COMMERCIAL_RESPONSE');
        console.info('ALBUM_SAVE_PROBE_SUCCESS',JSON.stringify({album_id:policy.album_id,release_type:policy.release_type,commercialReached:true,readOnly:true,activationChanged:false}));
        json(res,200,{ok:true,commercialReached:true,album_id:policy.album_id,release_type:policy.release_type,readOnly:true,activationChanged:false});
      }catch(e){console.warn('ALBUM_SAVE_PROBE_HELD');json(res,503,{ok:false,error:'save_probe_held'});}
      return;
    }
    if (path === '/api/album-arena/internal/closure') {
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const key=process.env.AJINE_ALBUM_ARENA_CLOSURE_TOKEN||'';
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const expected=Buffer.from('Bearer '+key);
      if(key.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{ok:false,error:'unauthorized'});return;}
      if(process.env.AJINE_ALBUM_ARENA_CLOSURE_ENABLED!=='true'){json(res,503,{ok:false,error:'closure_disabled'});return;}
      let packet;
      try{packet=await readJson(req);}catch(e){json(res,e.http||400,{ok:false,error:'invalid_request'});return;}
      try{
        const result=await writeAlbumArenaClosure(packet);
        json(res,200,{ok:true,...result});
      }catch{
        console.warn('ALBUM_ARENA_CLOSURE_HELD');
        json(res,503,{ok:false,error:'closure_held'});
      }
      return;
    }
    if (path.startsWith('/api/album-arena/public-copy/')) {
      if(req.method!=='GET'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const key=process.env.AJINE_ALBUM_ARENA_SCHEDULE_TOKEN||'';
      const expected=Buffer.from('Bearer '+key);
      if(key.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{ok:false,error:'unauthorized'});return;}
      const share=path.slice('/api/album-arena/public-copy/'.length);
      if(!/^share_[0-9]+$/.test(share)){json(res,400,{ok:false,error:'invalid_share'});return;}
      try{
        const state=await readAlbumArenaPublicCopy(share,{sourceToken:process.env.AJINE_THIRD_PARTY_DIRECTUS_TOKEN,token:TOKEN});
        json(res,200,{ok:true,...state});
      }catch(error){
        console.warn('ALBUM_ARENA_PUBLIC_COPY_HELD',String(error.message).slice(0,80));
        json(res,503,{ok:false,error:'public_copy_unavailable'});
      }
      return;
    }
    if (path.startsWith('/api/album-release/policy/')) {
      if(req.method!=='GET'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const key=process.env.AJINE_ALBUM_ARENA_SCHEDULE_TOKEN||'';
      const expected=Buffer.from('Bearer '+key);
      if(key.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{ok:false,error:'unauthorized'});return;}
      const share=path.slice('/api/album-release/policy/'.length);
      if(!/^share_[0-9]+$/.test(share)){json(res,400,{ok:false,error:'invalid_share'});return;}
      try{
        const state=await readAlbumReleasePolicy(share,{token:TOKEN});
        json(res,200,{ok:true,...state});
      }catch(error){
        console.warn('ALBUM_RELEASE_POLICY_HELD',String(error.message).slice(0,80));
        json(res,503,{ok:false,error:'release_policy_unavailable'});
      }
      return;
    }
    if (path.startsWith('/api/album-arena/schedule/')) {
      if(req.method!=='GET'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const key=process.env.AJINE_ALBUM_ARENA_SCHEDULE_TOKEN||'';
      const expected=Buffer.from('Bearer '+key);
      if(key.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{ok:false,error:'unauthorized'});return;}
      const share=path.slice('/api/album-arena/schedule/'.length);
      if(!/^share_[0-9]+$/.test(share)){json(res,400,{ok:false,error:'invalid_share'});return;}
      try{
        const purchaseOrderId=new URL(req.url,'http://localhost').searchParams.get('macroPurchaseOrder');
        if(purchaseOrderId!==null){
          if(!/^arena-po-[a-f0-9]{64}$/.test(purchaseOrderId)){json(res,400,{ok:false,error:'invalid_purchase_order'});return;}
          const handoff=await readArenaMacroRoomReady({albumId:'ALBUM-BETA-'+share,purchaseOrderId});
          json(res,200,{ok:true,...handoff});return;
        }
        const state=await readAlbumArenaSchedule(share,{token:TOKEN});
        json(res,200,{ok:true,...state});
      }catch(error){
        console.warn('ALBUM_ARENA_SCHEDULE_HELD',String(error.message).slice(0,80));
        json(res,503,{ok:false,error:'schedule_unavailable'});
      }
      return;
    }
    if (path === '/api/arena/campaign/artwork') {
      if(req.method!=='GET'){json(res,405,{error:'method_not_allowed'});return;}
      try {
        const campaign=await readArenaCampaign({baseUrl:DIRECTUS_URL,token:TOKEN});
        if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(campaign.artwork||'')) throw Error('artwork');
        const upstream=await fetch(new URL('/assets/'+campaign.artwork,DIRECTUS_URL),{headers:{Authorization:'Bearer '+TOKEN},redirect:'error',signal:AbortSignal.timeout(10000)});
        const type=upstream.headers.get('content-type')?.split(';')[0];
        const max=10*1024*1024;
        if(!upstream.ok||!['image/jpeg','image/png','image/webp','image/gif','image/avif'].includes(type)||Number(upstream.headers.get('content-length'))>max||!upstream.body) throw Error('artwork');
        const chunks=[];let size=0;const reader=upstream.body.getReader();
        try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('size');chunks.push(Buffer.from(value));}}finally{await reader.cancel().catch(()=>{});}
        res.writeHead(200,{'Content-Type':type,'Content-Length':size,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin'});
        res.end(Buffer.concat(chunks)); 
      } catch {json(res,404,{error:'artwork_unavailable'});}
      return;
    }
    if (path === '/api/arena/internal/owned-cards') {
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const expected=Buffer.from(process.env.AJINE_CAMPAIGN_SYNC_TOKEN||'');
      const supplied=Buffer.from(String(req.headers.authorization||'').replace(/^Bearer /,''));
      if(expected.length<32||supplied.length!==expected.length||!timingSafeEqual(expected,supplied)){
       json(res,401,{ok:false,error:'unauthorized'});return;
      }
      try {
       const data=await readJson(req);
       const cards=await readArenaOwnedCards(data.ownerId);
       json(res,200,{ok:true,cards});
      }catch(e){
       console.warn('ARENA_OWNED_CARDS_HELD',String(e.message).slice(0,60));
       json(res,503,{ok:false,error:'owned_cards_unavailable'});
      }
      return;
    }
    if (path === '/api/arena/internal/drop-intake') {
      if(req.method!=='GET'){json(res,405,{error:'method_not_allowed'});return;}
      const expected=Buffer.from(process.env.AJINE_CAMPAIGN_SYNC_TOKEN||'');
      const supplied=Buffer.from(String(req.headers.authorization||''));
      const bearer=Buffer.concat([Buffer.from('Bearer '),expected]);
      if(expected.length<32||supplied.length!==bearer.length||!timingSafeEqual(bearer,supplied)){json(res,401,{error:'unauthorized'});return;}
      try{
        const campaign=await readArenaCampaign({baseUrl:DIRECTUS_URL,token:TOKEN});
        const d=await readDropIntake(campaign);
        const result={ok:true,campaignId:d.campaignId,paid:d.paid,reserved:d.reserved,currentPoolSize:d.currentPoolSize,readOnly:true,executionEnabled:false};
        console.info('ARENA_DROP_INTAKE_PASS',JSON.stringify(result));
        json(res,200,result);
      }catch(e){console.error('ARENA_DROP_INTAKE_FAILED',String(e.message).slice(0,100));json(res,503,{ok:false,error:'drop_intake_failed'});}
      return;
    }
    if (path === '/api/arena/campaign/sync') {
      if(req.method!=='POST'){json(res,405,{error:'method_not_allowed'});return;}
      const expected=Buffer.from(process.env.AJINE_CAMPAIGN_SYNC_TOKEN||'');
      const supplied=Buffer.from(String(req.headers.authorization||'').replace(/^Bearer /,''));
      if(expected.length<32||supplied.length!==expected.length||!timingSafeEqual(expected,supplied)){json(res,401,{error:'unauthorized'});return;}
      try{const input=await readJson(req);json(res,200,{ok:true,campaign:await syncCampaign(input)});}
      catch(e){console.error('ARENA_CAMPAIGN_SYNC_FAILED',String(e.message).slice(0,100));json(res,503,{ok:false,error:'campaign_sync_failed'});}
      return;
    }
    if (path === '/api/arena/campaign') {
      if(req.method!=='GET'){json(res,405,{error:'method_not_allowed'});return;}
      if(!authorized(req)){json(res,401,{error:'unauthorized'});return;}
      try { json(res,200,{ok:true,campaign:await readArenaCampaign({baseUrl:DIRECTUS_URL,token:TOKEN})}); }
      catch { json(res,503,{ok:false,error:'campaign_unavailable'}); }
      return;
    }
    if (path === '/beta/block-radius-copy.json' || /^\/beta\/block-radius-copy\/[1-9][0-9]*\.json$/.test(path)) {
      if (req.method !== 'GET') { json(res,405,{error:'method_not_allowed'}); return; }
      try {
        const metadata=await buildFirstBetaMetadata({registrationId:path==='/beta/block-radius-copy.json'?'6':path.split('/').pop().slice(0,-5)});
        json(res,200,metadata);
      } catch(error) {
        console.warn('AJINE_BETA_METADATA_UNAVAILABLE',String(error?.message||'UNKNOWN').slice(0,100));
        json(res,503,{error:'beta_metadata_unavailable'});
      }
      return;
    }
    if (path === '/api/nft/polygon/beta-mint-preflight') {
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      if(!authorized(req)){json(res,401,{ok:false,error:'unauthorized'});return;}
      try{
        const registrationId=new URL(req.url,'http://localhost').searchParams.get('registrationId')||'6';
        if(!/^[1-9][0-9]*$/.test(registrationId)){json(res,422,{ok:false,error:'invalid_registration'});return;}
        const report=await checkBlockRadiusPreMint({registrationId});
        json(res,200,{ok:true,...report});
      }catch{
        json(res,503,{ok:false,error:'beta_preflight_unavailable',mintAuthorized:false});
      }
      return;
    }
    if (path === '/api/nft/polygon/beta-recover') {
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      const token=process.env.AJINE_BETA_MINT_OPERATOR_TOKEN;
      const header=String(req.headers.authorization||'');
      const supplied=Buffer.from(header.startsWith('Bearer ')?header.slice(7):'');
      const expected=Buffer.from(token||'');
      if(!token||token.length<32||supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{ok:false,error:'unauthorized'});return;}
      try{const query=new URL(req.url,'http://localhost').searchParams; const registrationId=query.get('registrationId'); const transactionHash=query.get('transactionHash'); const result=registrationId||transactionHash?await recoverVerifiedBetaReturn({registrationId,transactionHash}):await recoverFirstBetaReturn();json(res,200,{ok:true,...result});}
      catch(error){console.error('AJINE_BETA_RECOVERY_FAILED',String(error?.message||'UNKNOWN').slice(0,100));json(res,422,{ok:false,error:'recovery_failed',minted:false,stored:false});}
      return;
    }
    if (path === '/api/nft/polygon/beta-mint') {
      if (req.method !== 'POST') { json(res,405,{ok:false,error:'method_not_allowed'}); return; }
      if (process.env.AJINE_BETA_MINT_ENDPOINT_ENABLED !== 'true' ||
          process.env.AJINE_AMOY_MINT_ENABLED !== 'true' ||
          process.env.AJINE_BETA_MINT_DELIVERY_READY !== 'true') {
        json(res,503,{ok:false,error:'beta_mint_locked',minted:false}); return;
      }
      const token=process.env.AJINE_BETA_MINT_OPERATOR_TOKEN;
      const header=String(req.headers.authorization||'');
      const supplied=Buffer.from(header.startsWith('Bearer ')?header.slice(7):'');
      const expected=Buffer.from(typeof token==='string'?token:'');
      if(!token||token.length<32||supplied.length!==expected.length||
         !timingSafeEqual(supplied,expected)) {
        json(res,401,{ok:false,error:'unauthorized'}); return;
      }
      let body;
      try{body=await readJson(req);}
      catch(error){json(res,error.http||400,{ok:false,error:error.message});return;}
      if(!/^[1-9][0-9]*$/.test(String(body?.registrationId))||typeof body?.metadataUri!=='string'||
         body.metadataUri.length>2048) {
        json(res,422,{ok:false,error:'beta_mint_request_invalid'});return;
      }
      try{
        const result=await runFirstBetaMint({registrationId:String(body.registrationId),metadataUri:body.metadataUri});
        json(res,result.stored===true?200:202,{ok:result.stored===true,...result});
      }catch(error){
        // Never retry an uncertain transaction automatically; reconcile by exact copy on Polygon.
        const uncertain=String(error?.message||'').startsWith('MINT_CONFIRMATION_UNCERTAIN_RECONCILE_');
        console.error('AJINE_BETA_MINT_ATTEMPT',JSON.stringify({
          registrationId:String(body.registrationId),errorCode:uncertain?'CONFIRMATION_UNCERTAIN':String(error?.message||'MINT_FAILED').slice(0,90)
        }));
        json(res,uncertain?409:422,{ok:false,
          error:uncertain?'mint_confirmation_uncertain_reconcile_required':'beta_mint_failed',
          reconciliationRequired:uncertain,delivered:false});
      }
      return;
    }
    if (path === '/api/nft/preprint/registration-check') {
      // Read-only, private check. Returns booleans only; does not return owner or payment details.
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (process.env.AJINE_NFT_PREPRINT_REGISTRATION_CHECK_ENABLED !== 'true') {
        json(res,503,{passed:false,error:'preprint_registration_check_disabled',minted:false}); return;
      }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      let body;
      try { body=await readJson(req); }
      catch(error){ json(res,error.http||400,{error:error.message}); return; }
      try {
        const evidence=await readCommercialPreprintRegistration(body?.registrationId);
        const valid=evidence.registrationVerified===true&&
          evidence.paymentRecordMatched===true&&evidence.ownershipVerified===true;
        json(res,valid?200:422,{passed:valid,
          registrationId:evidence.registrationId,
          checks:{registration:valid,paymentRecord:valid,exactOwnershipCopy:valid},
          rarityVerified:false,metadataVerified:false,mintAuthorized:false,minted:false});
      }catch(error){
        const messages={
          INVALID_PREPRINT_REGISTRATION_ID:'invalid_registration_id',
          PREPRINT_EVIDENCE_TOKEN_UNAVAILABLE:'registration_service_token_missing',
          PREPRINT_REGISTRATION_READBACK_FAILED:'registration_readback_unavailable',
          PREPRINT_REGISTRATION_EVIDENCE_INVALID:'registration_evidence_mismatch'
        };
        json(res,422,{passed:false,error:messages[error?.message]||'registration_evidence_unavailable',
          mintAuthorized:false,minted:false});
      }
      return;
    }
    if (path === '/api/nft/polygon/mint-preflight') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      const {JsonRpcProvider,Wallet,Contract,getAddress,ZeroAddress}=await import('ethers');
      const env=process.env;
      const checks={rpc:!!env.POLYGON_AMOY_RPC_URL,signer:!!env.AJINE_AMOY_MINT_PRIVATE_KEY,contract:!!env.AJINE_AMOY_NFT_CONTRACT,custody:!!env.AJINE_AMOY_CUSTODY_ADDRESS,
        chain:false,contractDeployed:false,signerOwnsContract:false,signerFunded:false,signerMatchesCustody:false};
      // Safe Render-value diagnostics: shape only; never return secret contents or fragments.
      const describe=(value,kind)=>{
        const v=typeof value==='string'?value:'';
        const expected=kind==='privateKey'?66:42;
        const hex=/^[0-9a-fA-F]$/;
        const prefix=v.slice(0,2)==='0x';
        // Reveal only character categories and counts, never actual secret characters.
        const invalidPositions=[...v].reduce((n,c,i)=>n+(i<2 ? (i===0?c!=='0':c!=='x') : !hex.test(c)?1:0),0);
        return {
          present:v.length>0,length:v.length,expectedLength:expected,
          leadingOrTrailingWhitespace:v!==v.trim(),
          whitespaceAnywhere:/\\s/.test(v),
          leadingWhitespace:v.length>0 && v[0].trim()==='',
          trailingWhitespace:v.length>0 && v[v.length-1].trim()==='',
          quoteWrapped:/^['"]|['"]$/.test(v),
          hasHexPrefix:prefix,
          invalidCharacterCount:invalidPositions,
          validHexShape:kind==='privateKey'?/^0x[0-9a-fA-F]{64}$/.test(v):/^0x[0-9a-fA-F]{40}$/.test(v)
        };
      };
      const environmentFormat={
        mintPrivateKey:describe(env.AJINE_AMOY_MINT_PRIVATE_KEY,'privateKey'),
        custodyAddress:describe(env.AJINE_AMOY_CUSTODY_ADDRESS,'address'),
        contractAddress:describe(env.AJINE_AMOY_NFT_CONTRACT,'address')
      };
      const failures={};
      const probe=async(name,fn)=>{
        try{checks[name]=await fn()===true;if(!checks[name])failures[name]='CHECK_FALSE';}
        catch(error){
          checks[name]=false;
          // Only return safe error category; do not expose RPC URLs, addresses, or credentials.
          const allowed=['TIMEOUT','SERVER_ERROR','NETWORK_ERROR','INVALID_ARGUMENT','CALL_EXCEPTION','BAD_DATA','UNKNOWN_ERROR'];
          failures[name]=allowed.includes(error?.code)?error.code:'RPC_OR_VALIDATION_ERROR';
        }
      };
      let provider;
      try{
        if(checks.rpc){
          provider=new JsonRpcProvider(env.POLYGON_AMOY_RPC_URL,{name:'polygon-amoy',chainId:80002},{staticNetwork:true});
          await probe('chain',async()=>BigInt(await provider.send('eth_chainId',[]))===80002n);
          if(checks.chain){
            let signer=null,contractAddress=null,custodyAddress=null;
            if(checks.signer){try{signer=new Wallet(env.AJINE_AMOY_MINT_PRIVATE_KEY,provider);}catch{failures.signer='INVALID_SIGNER_KEY';}}
            if(checks.contract){try{contractAddress=getAddress(env.AJINE_AMOY_NFT_CONTRACT);}catch{failures.contract='INVALID_CONTRACT_ADDRESS';}}
            if(checks.custody){try{custodyAddress=getAddress(env.AJINE_AMOY_CUSTODY_ADDRESS);}catch{failures.custody='INVALID_CUSTODY_ADDRESS';}}
            if(signer&&custodyAddress)await probe('signerMatchesCustody',async()=>signer.address===custodyAddress && custodyAddress!==ZeroAddress);
            if(signer)await probe('signerFunded',async()=>(await provider.getBalance(signer.address))>0n);
            if(contractAddress){
              await probe('contractDeployed',async()=>contractAddress!==ZeroAddress&&(await provider.getCode(contractAddress))!=='0x');
              if(checks.contractDeployed&&signer){
                await probe('signerOwnsContract',async()=>{
                  const contract=new Contract(contractAddress,['function owner() view returns (address)'],provider);
                  return getAddress(await contract.owner())===signer.address;
                });
              }else failures.signerOwnsContract='DEPENDENCY_NOT_READY';
            }
          }
        }
      }finally{provider?.destroy();}
      const passed=Object.values(checks).every(Boolean);
      json(res,passed?200:503,{passed,checks,failures,environmentFormat,mintEnabled:env.AJINE_AMOY_MINT_ENABLED==='true',minted:false,stored:false});
      return;
    }
    if (path === '/api/pipeline2/directus/ping') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) { json(res,503,{error:'connection_disabled'}); return; }
      const expected = Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header = req.headers.authorization || '';
      const supplied = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) {
        json(res,401,{error:'unauthorized'}); return;
      }
      const result = await pingPipeline2RegistrationDirectus({token:TOKEN,baseUrl:DIRECTUS_URL});
      json(res,result.ok?200:503,result);
      return;
    }
    if (path === '/api/pipeline2/burn-board/execute-confirmed') {
      if (req.method !== 'POST') { json(res,405,{ok:false,error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) {
        json(res,503,{ok:false,error:'burn_connection_disabled'}); return;
      }
      const secret=process.env.AJINE_PIPELINE2_CONNECTION_TOKEN;
      const supplied=String(req.headers.authorization||'').startsWith('Bearer ')?String(req.headers.authorization).slice(7):'';
      if(!secret||secret.length<32||Buffer.byteLength(supplied)!==Buffer.byteLength(secret)||
          !timingSafeEqual(Buffer.from(supplied),Buffer.from(secret))){
        json(res,401,{ok:false,error:'unauthorized'});return;
      }
      let input;
      try{input=await readJson(req);}catch(error){json(res,error.http||400,{ok:false,error:error.message});return;}
      if(input?.recoveryOnly===true){
        if(process.env.AJINE_FINAL_BURN_RECOVERY_ENABLED!=='true'){
          json(res,503,{ok:false,error:'burn_recovery_disabled'});return;
        }
      }else if(process.env.AJINE_FINAL_BURN_EXECUTION_ENABLED!=='true'||
                process.env.AJINE_AMOY_BURN_ENABLED!=='true'){
        json(res,503,{ok:false,error:'burn_execution_disabled'});return;
      }
      try{
        const {completeDiscountBurn,recoverDiscountBurn}=await import('./pipeline2CompleteDiscountBurn.mjs');
        const result=input?.recoveryOnly===true?
          await recoverDiscountBurn({input}):await completeDiscountBurn({input});
        json(res,200,result);
      }catch(error){
        console.error('AJINE_PIPELINE2_FINAL_EXECUTION_HELD',String(error?.message||'FAILED').slice(0,100));
        json(res,409,{ok:false,error:'burn_execution_held',retryAllowed:false});
      }
      return;
    }
    if (path === '/api/pipeline2/burn-board/authorization') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) { json(res,503,{error:'connection_disabled'}); return; }
      const expected=Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header=req.headers.authorization||'';
      const supplied=Buffer.from(header.startsWith('Bearer ')?header.slice(7):'');
      if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{error:'unauthorized'});return;}
      let b;
      try{b=await readJson(req);}catch(error){json(res,error.http||400,{error:error.message});return;}
      const positive=v=>typeof v==='string'&&/^[1-9][0-9]*$/.test(v);
      if(!b||!positive(b.registrationId)||BigInt(b.registrationId)<=6n||!Number.isSafeInteger(b.ownershipRecordId)||b.ownershipRecordId<1||
         typeof b.albumId!=='string'||!/^ALBUM-BETA-[A-Za-z0-9_-]+$/.test(b.albumId)||
         typeof b.copyNumber!=='string'||!/^COPY-BETA-[1-9][0-9]*$/.test(b.copyNumber)||
         typeof b.contractAddress!=='string'||b.contractAddress.toLowerCase()!=='0xa8d7598d2be127727f15667f4f5b4773ff1ec361'||
         !positive(b.tokenId)||typeof b.mintTransactionHash!=='string'||!/^0x[0-9a-f]{64}$/i.test(b.mintTransactionHash)||
         b.network!=='polygon-amoy'||!['discount','jingles'].includes(b.option)||b.agreementVersion!==(b.option==='jingles'?'jingles-v2':'discount-v1')||
         typeof b.agreementId!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.agreementId)||
         typeof b.acceptedAt!=='string'||!Number.isFinite(Date.parse(b.acceptedAt))||Date.parse(b.acceptedAt)>Date.now()||
         typeof b.userId!=='string'||!b.userId||b.userId.length>200){
        json(res,422,{error:'invalid_burn_authorization'});return;
      }
      // Explicit read-only diagnostic. Never stages, reserves or burns an NFT.
      // Authenticated by the existing private Pipeline 2 connection token.
      if(b.verificationOnly===true){
        if(b.withdrawal||b.renewal){json(res,422,{ok:false,error:'verification_only_conflict',burn_enabled:false});return;}
        try{
          const {verifyNftBurnAdmission}=await import('./pipeline2BurnAdmissionReadback.mjs');
          const verification=await verifyNftBurnAdmission({authorization:b});
          console.info('AJINE_PIPELINE2_BURN_READBACK_VERIFIED',JSON.stringify({registrationId:b.registrationId,agreementId:b.agreementId,eventId:verification.agreementEventId}));
          json(res,200,{ok:true,verified:true,registrationId:verification.registrationId,agreementId:verification.agreementId,tokenId:verification.tokenId,agreementEventId:verification.agreementEventId,eventCount:verification.eventCount,stored:false,reserved:false,burn_enabled:false});
        }catch(error){
          console.warn('AJINE_PIPELINE2_BURN_READBACK_HELD',String(error?.message||'FAILED').slice(0,100));
          json(res,422,{ok:false,verified:false,stored:false,reserved:false,burn_enabled:false,error:'readback_held'});
        }
        return;
      }
      // Final customer-confirmed reservation: never executes a Polygon burn.
      // Existing private Pipeline 2 bearer authentication is enforced above.
      if(b.reserveOnly===true){
        const validEvent=typeof b.expectedEventId==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(b.expectedEventId);
        if(b.confirmBurn!==true||!validEvent||b.withdrawal||b.renewal||b.verificationOnly===true){
          json(res,422,{ok:false,reserved:false,burn_enabled:false,error:'final_reservation_invalid'});return;
        }
        try{
          const {reserveVerifiedNftBurn}=await import('./pipeline2BurnReservation.mjs');
          const result=await reserveVerifiedNftBurn({authorization:b});
          json(res,200,{ok:true,...result,burn_enabled:false});
        }catch(error){
          console.warn('AJINE_PIPELINE2_RESERVATION_HELD',String(error?.message||'FAILED').slice(0,100));
          json(res,409,{ok:false,reserved:false,burn_enabled:false,error:'reservation_held'});
        }
        return;
      }
      // Authenticated staging only. No burn execution.
      console.info('AJINE_PIPELINE2_AUTHORIZATION_RECEIVED',JSON.stringify({registrationId:b.registrationId,agreementId:b.agreementId,tokenId:b.tokenId}));
      try {
        const {stageVerifiedBurnEvidence}=await import('./pipeline2VerifiedBurnEvidence.mjs');
        const result=await stageVerifiedBurnEvidence({authorization:b});
        console.info('AJINE_PIPELINE2_AUTHORIZATION_STORED',JSON.stringify({registrationId:b.registrationId,agreementId:b.agreementId,tokenId:b.tokenId}));
        json(res,200,{ok:true,...result,burn_enabled:false});
      } catch(error) {
        console.warn('AJINE_PIPELINE2_AUTHORIZATION_HELD',JSON.stringify({registrationId:b.registrationId,reason:String(error.message).slice(0,160)}));
        json(res,422,{ok:false,error:'authorization_storage_held',stored:false,burn_enabled:false});
      }
      return;
    }
    if (path === '/api/pipeline2/export-holding-room/outgoing-preview') {
      res.setHeader('Cache-Control','no-store');
      if(req.method!=='POST'){json(res,405,{error:'method_not_allowed'});return;}
      if(!pipeline2ConnectionEnabled()){json(res,503,{error:'connection_disabled'});return;}
      const expected=Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header=req.headers.authorization||'';
      const supplied=Buffer.from(header.startsWith('Bearer ')?header.slice(7):'');
      if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{error:'unauthorized'});return;}
      let body;
      try{body=await readJson(req);}catch(e){json(res,e.http||400,{error:'invalid_request'});return;}
      if(!body||Object.keys(body).join(',')!=='request_id'||typeof body.request_id!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.request_id)){json(res,422,{error:'invalid_request'});return;}
      try{
        const {previewHoldingRoomOutgoing}=await import('./exportHoldingRoomPreview.mjs');
        const receipt=await previewHoldingRoomOutgoing(body.request_id);
        console.info('AJINE_EXPORT_OUTGOING_PREVIEW_READY',JSON.stringify({request_id:body.request_id,delivery_enabled:false}));
        json(res,200,{ok:true,...receipt});
      }catch(e){json(res,422,{ok:false,error:'export_outgoing_held',delivery_enabled:false,execution_enabled:false});}
      return;
    }
    if (path === '/api/pipeline2/export-board/authorization') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) { json(res,503,{error:'connection_disabled'}); return; }
      const expected=Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header=req.headers.authorization||'';
      const supplied=Buffer.from(header.startsWith('Bearer ')?header.slice(7):'');
      if(supplied.length!==expected.length||!timingSafeEqual(supplied,expected)){json(res,401,{error:'unauthorized'});return;}
      let body;
      try{body=await readJson(req);}catch(e){json(res,e.http||400,{error:e.message});return;}
      try{
        const {stageExportRequest}=await import('./pipeline2ExportRegistry.mjs');
        const receipt=await stageExportRequest(body);
        console.info('AJINE_EXPORT_REGISTRY_STORED',JSON.stringify({requestId:receipt.requestId,status:receipt.status}));
        json(res,200,{ok:true,board:'export-board',...receipt});
      }catch(e){json(res,422,{ok:false,error:'export_authorization_held',stored:false,execution_enabled:false});}
      return;
    }
    if (path === '/api/pipeline2/export-board/preview') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) { json(res,503,{error:'connection_disabled'}); return; }
      const expected = Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header = req.headers.authorization || '';
      const supplied = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) { json(res,401,{error:'unauthorized'}); return; }
      let body;
      try { body = await readJson(req); } catch(error) { json(res,error.http || 400,{error:error.message}); return; }
      const preparing=body?.event_type==='pipeline5.eslab.prepare';
      const keys=preparing
        ? 'agreement_id,contract_address,copy_number,event_type,network,record_id,registration_id,request_id,schema_version,token_id,user_id'
        : 'contract_address,copy_number,event_type,network,registration_id,request_id,schema_version,token_id';
      if (!body || Object.keys(body).sort().join(',') !== keys ||
          (preparing && (!/^user_[A-Za-z0-9]+$/.test(body.user_id)||!Number.isSafeInteger(body.record_id)||body.record_id<1||!/^[a-f0-9-]{36}$/.test(body.agreement_id))) ||
          body.schema_version !== 1 || (!preparing && body.event_type !== 'pipeline5.export.preview') || body.network !== 'polygon-amoy' ||
          !/^[A-Za-z0-9_-]{8,100}$/.test(typeof body.request_id==='string'?body.request_id:'') ||
          !/^[1-9][0-9]*$/.test(typeof body.registration_id==='string'?body.registration_id:'') ||
          !/^COPY-BETA-[1-9][0-9]*$/.test(typeof body.copy_number==='string'?body.copy_number:'') ||
          !/^[1-9][0-9]*$/.test(typeof body.token_id==='string'?body.token_id:'') ||
          !/^0x[0-9a-f]{40}$/i.test(typeof body.contract_address==='string'?body.contract_address:'')) {
        json(res,422,{error:'invalid_export_preview'}); return;
      }
      const exportSlots = Object.fromEntries(Object.entries({requestId:body.request_id,registrationId:body.registration_id,copyNumber:body.copy_number,tokenId:body.token_id}).map(([key,value])=>[key,{value,status:'ready'}]));
      let nftEvidence;
      try {
        const {readExportNftSlots}=await import('./exportGatheringNft.mjs');
        if(preparing){
          res.setHeader('Cache-Control','no-store');
          const {stagePackage}=await import('./eslabPackage.mjs');
          const receipt=await readExportNftSlots(body,stagePackage);
          json(res,200,{ok:true,...receipt});
          return;
        }
        nftEvidence=await readExportNftSlots(body);
      } catch(e) {
        console.warn('AJINE_EXPORT_NFT_EVIDENCE_HELD',JSON.stringify({request_id:body.request_id}));
        json(res,422,{ok:false,error:'export_nft_evidence_held',execution_enabled:false});return;
      }
      console.info('AJINE_EXPORT_NFT_EVIDENCE_READY',JSON.stringify({request_id:body.request_id,registration_id:body.registration_id,source:nftEvidence.source,slots:Object.keys(nftEvidence.slots).length,freshChainVerified:false}));
      console.info('AJINE_EXPORT_BOARD_RECEIVED',JSON.stringify({request_id:body.request_id,registration_id:body.registration_id}));
      json(res,200,{ok:true,board:'gathering-board',request_id:body.request_id,export_slots:exportSlots,nft_evidence:nftEvidence,landing_board:'export-board',stored:false,ownershipVerified:false,execution_enabled:false});
      return;
    }
    if (path === '/api/pipeline2/burn-board/preview') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (!pipeline2ConnectionEnabled()) { json(res,503,{error:'connection_disabled'}); return; }
      const expected = Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header = req.headers.authorization || '';
      const supplied = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied,expected)) {
        json(res,401,{error:'unauthorized'}); return;
      }
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res,error.http || 400,{error:error.message}); return; }
      if (!body || Object.keys(body).sort().join(',') !== 'contract_address,copy_number,event_type,network,option,request_id,schema_version,token_id' ||
          body.schema_version !== 1 || body.event_type !== 'pipeline2.burn.preview' ||
          body.option !== 'discount' || body.network !== 'polygon-amoy' ||
          typeof body.request_id !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(body.request_id) ||
          typeof body.contract_address !== 'string' || !/^0x[0-9a-f]{40}$/i.test(body.contract_address) ||
          typeof body.token_id !== 'string' || !/^[1-9][0-9]*$/.test(body.token_id) ||
          typeof body.copy_number !== 'string' || !/^[A-Za-z0-9_-]{1,80}$/.test(body.copy_number)) {
        json(res,422,{error:'invalid_burn_preview'}); return;
      }
      console.info('AJINE_PIPELINE2_BURN_BOARD_RECEIVED',JSON.stringify({request_id:body.request_id,option:body.option}));
      json(res,200,{ok:true,board:'burn-board',request_id:body.request_id,received:body,stored:false,burn_enabled:false});
      return;
    }
    if (path === '/api/pipeline2/connection/ping') {
      if (req.method !== 'POST') { json(res, 405, { error: 'method_not_allowed' }); return; }
      if (!pipeline2ConnectionEnabled()) { json(res, 503, { error: 'connection_disabled' }); return; }
      const expected = Buffer.from(process.env.AJINE_PIPELINE2_CONNECTION_TOKEN);
      const header = req.headers.authorization || '';
      const supplied = Buffer.from(header.startsWith('Bearer ') ? header.slice(7) : '');
      if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
        json(res, 401, { error: 'unauthorized' }); return;
      }
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res, error.http || 400, { error: error.message }); return; }
      const result = validatePipeline2Handshake(body);
      json(res, result.ok ? 200 : 422, result);
      return;
    }
    if (path === MOCK_JSON_PATH) {
      if (!MOCK_JSON_ENABLED) { json(res, 503, {error:'mock_json_disabled'}); return; }
      const origin = betaSignalCors(req.headers.origin);
      if (!origin) { json(res, 403, {error:'origin_not_allowed'}); return; }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary','Origin');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, {'Access-Control-Allow-Methods':'POST, OPTIONS',
          'Access-Control-Allow-Headers':'Content-Type',
          'Cache-Control':'no-store'}); res.end(); return;
      }
      if (req.method !== 'POST') { json(res, 405, {error:'method_not_allowed'}); return; }
      let body;
      try { body = await readJson(req); }
      catch(error) { json(res, error.http || 400, {error:error.message}); return; }
      const result = inspectMockJson(body, previewRegistration);
      if (!result.ok) { json(res, 422, result); return; }
      // Only after exact mock fixture validation: project the six synthetic
      // fields onto the read-only board. No state, database, or NFT mutations.
      const board = buildNftGatheringBoard({
        mockRegistration: { accepted: true, record: body },
      });
      json(res, 200, {
        ...result,
        gathering_board: {
          version: board.version,
          mode: board.mode,
          registration_slots: Object.fromEntries(
            Object.entries(board.groups.registration).map(([name, field]) =>
              [name, { value: field.value, status: field.status }])
          ),
          stored: false,
          minted: false,
        },
      });
      return;
    }
    if(path==='/api/registration/album-back/trigger'){
      if(req.method!=='POST'||req.headers.origin){json(res,403,{ok:false});return;}
      if(process.env.AJINE_ALBUM_BACK_AUTOMATION_ENABLED!=='true'){json(res,503,{ok:false});return;}
      const token=process.env.AJINE_ALBUM_BACK_RETURN_TOKEN||'';
      const expected=Buffer.from('Bearer '+token),supplied=Buffer.from(req.headers.authorization||'');
      if(token.length<32||expected.length!==supplied.length||!timingSafeEqual(expected,supplied)){json(res,401,{ok:false});return;}
      const body=await readJson(req);
      const id=body?.registrationId,min=process.env.AJINE_ALBUM_BACK_MIN_REGISTRATION_ID;
      if(typeof id!=='string'||! /^[1-9][0-9]{0,17}$/.test(id)||! /^[1-9][0-9]{0,17}$/.test(min||'')||BigInt(id)<BigInt(min)){json(res,400,{ok:false});return;}
      const {queueAlbumBackRegistration}=await import('./albumBackAutomation.mjs');
      void queueAlbumBackRegistration(id).then(()=>console.info('AJINE_ALBUM_BACK_EVENT_DELIVERED',JSON.stringify({registrationId:id}))).catch(e=>console.warn('AJINE_ALBUM_BACK_EVENT_HELD',JSON.stringify({registrationId:id,code:/^[A-Z_0-9]{1,80}$/.test(e.message??'')?e.message:'UNCLASSIFIED'})));
      json(res,202,{ok:true,accepted:true});return;
    }
    if (path === BETA_SIGNAL_PATH) {
      // Browser metadata ONLY. No customer IDs, token or payment data ever accepted.
      if (!BETA_SIGNAL_ENABLED) { json(res, 503, {error:'beta_signal_disabled'}); return; }
      const origin = betaSignalCors(req.headers.origin);
      if (!origin) { json(res, 403, {error:'origin_not_allowed'}); return; }
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      if (req.method === 'OPTIONS') {
        res.writeHead(204, { 'Access-Control-Allow-Methods':'POST, OPTIONS',
          'Access-Control-Allow-Headers':'Content-Type',
          'Access-Control-Max-Age':'300','Cache-Control':'no-store' });
        res.end();
        return;
      }
      if (req.method !== 'POST') { json(res, 405, {error:'method_not_allowed'}); return; }
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res, error.http || 400, {error:error.message}); return; }
      if (!validateBetaSignal(body)) { json(res, 422, {error:'beta_signal_invalid'}); return; }
      // Execute the existing six-field validation in-process with synthetic BETA data only.
      // No outbound HTTP, customer data, private-token exposure, or database writes.
      const result = completeBetaRegistrationPreview(body, previewRegistration);
      json(res, result.ok ? 200 : 422, result);
      return;
    }
    if (path === '/api/integrations/registration/evidence/connectivity') {
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (process.env.AJINE_COMMERCIAL_REGISTRATION_EVIDENCE_ENABLED !== 'true') {
        json(res,503,{error:'commercial_evidence_disabled'}); return;
      }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      const result=await inspectCommercialDirectusConnection();
      json(res,result.connected?200:503,{test:'commercial-directus-connection',
        ...result,releaseAuthorized:false,stored:false});
      return;
    }
    if (path === '/api/integrations/registration/evidence/inspect') {
      // Private server-to-server evidence inspection; no customer data echoed.
      if (req.method !== 'POST') { json(res, 405, {error:'method_not_allowed'}); return; }
      if (process.env.AJINE_COMMERCIAL_REGISTRATION_EVIDENCE_ENABLED !== 'true') {
        json(res, 503, {error:'commercial_evidence_disabled'}); return;
      }
      if (!authorized(req)) { json(res, 401, {error:'unauthorized'}); return; }
      let body;
      try { body = await readJson(req); }
      catch(error) { json(res, error.http || 400, {error:error.message}); return; }
      const result = await inspectCommercialRegistrationEvidence({
        registrationId:body?.registrationId,albumId:body?.albumId,copyNumber:body?.copyNumber
      });
      json(res, result.matched ? 200 : 422, {
        matched:result.matched,status:result.status,reason:result.reason,
        registrationAuthorized:false,polygonProofVerified:false,
        releaseAuthorized:false,delivered:false,stored:false
      });
      return;
    }
    if (path === '/api/integrations/registration/pipeline1/return-test') {
      // Server-to-server Pipeline 1 round-trip. No release or persistence.
      if (req.method !== 'POST') { json(res,405,{error:'method_not_allowed'}); return; }
      if (process.env.AJINE_PIPELINE1_RETURN_ENABLED !== 'true') {
        json(res,503,{error:'pipeline1_return_disabled'}); return;
      }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      const token = process.env.AJINE_PIPELINE1_RETURN_TOKEN;
      if (!token || token.length < 32) {
        json(res,503,{error:'return_token_not_configured'}); return;
      }
      let body;
      try { body = await readJson(req); }
      catch(error) { json(res,error.http || 400,{error:error.message}); return; }
      try {
        // Inputs are untrusted; assembler enforces identity consistency.
        // Always hold: no live payment or Polygon proof is established here.
        const {registration,purchase,ownership} = body || {};
        const returnPackage = assemblePipeline1OwnershipReturn({
          registration,purchase,ownership,synthetic:true,
          registrationAuthorized:false,polygonProofVerified:false
        });
        const response = await fetch(
          'https://stripe-beta.onrender.com/api/registration/pipeline1/return', {
            method:'POST',
            headers:{'Content-Type':'application/json',Authorization:'Bearer ' + token},
            body:JSON.stringify({originalRegistration:registration,returnPackage}),
            signal:AbortSignal.timeout(10000)
          });
        const receipt = await response.json().catch(()=>null);
        if (!response.ok || receipt?.received !== true ||
            receipt?.registrationMatched !== true || receipt?.stored !== false ||
            receipt?.delivered !== false) {
          json(res,502,{ok:false,error:'registration_return_not_confirmed',
            upstreamStatus:response.status,stored:false,delivered:false});
          return;
        }
        json(res,200,{ok:true,roundTripConfirmed:true,registrationMatched:true,
          copyNumber:receipt.copyNumber,status:'hold',
          stored:false,delivered:false});
      } catch(error) {
        json(res,422,{ok:false,error:error?.message || 'invalid_pipeline1_package',
          stored:false,delivered:false});
      }
      return;
    }
    if (path === '/api/integrations/pipeline3/customer-store') {
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      if(process.env.AJINE_PIPELINE3_RECEIVER_ENABLED!=='true'){json(res,503,{ok:false,error:'pipeline3_disabled'});return;}
      const token=process.env.AJINE_PIPELINE3_DELIVERY_TOKEN||'';
      const supplied=String(req.headers.authorization||'');
      const received=Buffer.from(supplied.startsWith('Bearer ')?supplied.slice(7):'');
      const expected=Buffer.from(token);
      if(token.length<32||received.length!==expected.length||!timingSafeEqual(received,expected)){
        json(res,401,{ok:false,error:'unauthorized'});return;
      }
      let stage='read_json';
      try{
        const body=await readJson(req);
        stage='decrypt_validate';
        const record=decodePipeline3Customer(body);
        stage='registry_storage';
        const receipt=await registerEncryptedCustomer(record);
        if(receipt.stored!==true)throw Error('PIPELINE3_STORAGE_NOT_CONFIRMED');
        console.info('AJINE_PIPELINE3_REGISTRY_PASS',JSON.stringify({stored:true,outcome:receipt.outcome}));
        json(res,200,{ok:true,stored:true,outcome:receipt.outcome});
      }catch(error){
        const allowed=new Set(['PIPELINE3_KEY_REQUIRED','PIPELINE3_ENVELOPE_INVALID','PIPELINE3_PROFILE_INVALID','CUSTOMER_KEY_MISSING','CUSTOMER_DIRECTUS_NOT_CONFIGURED','CUSTOMER_ISSUER_NOT_CONFIGURED','CUSTOMER_REGISTRATION_INVALID','CUSTOMER_PROFILE_INVALID','CUSTOMER_READBACK_UNAVAILABLE','CUSTOMER_RECORD_AMBIGUOUS','CUSTOMER_REFERENCE_INVALID','CUSTOMER_IDENTITY_CONFLICT','CUSTOMER_EMAIL_CONFLICT','CUSTOMER_PROFILE_CONFLICT','CUSTOMER_PROFILE_WRITE_REJECTED','CUSTOMER_PROFILE_READBACK_FAILED','CUSTOMER_WRITE_REJECTED','CUSTOMER_WRITE_NOT_CONFIRMED','CUSTOMER_ENVELOPE_INVALID','PIPELINE3_STORAGE_NOT_CONFIRMED']);
        console.warn('AJINE_PIPELINE3_REGISTRY_HELD',JSON.stringify({stage,code:allowed.has(error?.message)?error.message:'UNCLASSIFIED',transportKeyConfigured:/^[a-fA-F0-9]{64}$/.test(process.env.AJINE_PIPELINE3_TRANSPORT_KEY||'')}));
        json(res,503,{ok:false,stored:false,error:'pipeline3_customer_not_confirmed'});
      }
      return;
    }
    if (path === '/api/integrations/registration/customer-store') {
      // Separate opt-in write boundary; inspection always stays read-only.
      if(req.method!=='POST'){json(res,405,{ok:false,error:'method_not_allowed'});return;}
      if(process.env.AJINE_CUSTOMER_REGISTRY_WRITE_ENABLED!=='true'){json(res,503,{ok:false,error:'customer_registry_write_disabled'});return;}
      // Independent delivery capability: the read-only preview token cannot write.
      const writeToken=process.env.AJINE_CUSTOMER_REGISTRY_DELIVERY_TOKEN;
      const supplied=String(req.headers.authorization||'');
      const received=Buffer.from(supplied.startsWith('Bearer ')?supplied.slice(7):'');
      const expected=Buffer.from(writeToken||'');
      if(!writeToken||writeToken.length<32||writeToken===PREVIEW_TOKEN||
         !supplied.startsWith('Bearer ')||received.length!==expected.length||
         !timingSafeEqual(received,expected)){
        json(res,401,{ok:false,error:'unauthorized'});return;
      }
      let body;
      try{body=await readJson(req);}catch(error){json(res,error.http||400,{ok:false,error:error.message});return;}
      const result=validateConfirmedRegistrationJson(body);
      if(!result.ok||!result.record.customer){json(res,422,{ok:false,error:'invalid_customer_registration'});return;}
      const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,record:result.record}});
      if(!['clerkUserId','clerkIssuer'].every(key=>board.groups.customer[key]?.status==='ready')||
         !Object.values(board.groups.registration).every(slot=>slot.status==='ready')){
        json(res,422,{ok:false,error:'customer_gathering_incomplete'});return;
      }
      try{
        const profileLanded=['registeredEmail','registeredName'].every(key=>board.groups.customer[key]?.status==='ready');
        const receipt=await registerEncryptedCustomer(result.record);
        console.info('AJINE_CUSTOMER_PROFILE_DELIVERY',JSON.stringify({profileLanded,stored:true}));
        console.info('AJINE_CUSTOMER_REGISTRY_PASS',JSON.stringify({stored:true,outcome:receipt.outcome}));
        json(res,200,{ok:true,stored:true,outcome:receipt.outcome,customer_slots_landed:true,customer_profile_landed:profileLanded});
      }catch{
        console.warn('AJINE_CUSTOMER_REGISTRY_HELD');
        json(res,503,{ok:false,stored:false,error:'customer_registry_not_confirmed'});
      }
      return;
    }
    if (path === '/api/integrations/registration/inspect') {
      // Private backend-to-backend JSON validation only. Off by default.
      // Never writes registration records, validates payments, or mints.
      if (req.method !== 'POST') { json(res, 405, {error:'method_not_allowed'}); return; }
      if (!INTAKE_INSPECT_ENABLED) { json(res, 503, {error:'intake_inspection_disabled'}); return; }
      if (!authorized(req)) { json(res, 401, {error:'unauthorized'}); return; }
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res, error.http || 400, {error:error.message}); return; }
      const result = validateConfirmedRegistrationJson(body);
      // Pipeline 1 landing proof: project the validated registration contract
      // into the existing Gathering Board without persisting or echoing PII.
      const board = result.ok ? buildNftGatheringBoard({
        verifiedRegistration:{verified:true,record:result.record}
      }) : null;
      const landing = board ? Object.fromEntries(
        Object.entries(board.groups.registration).map(([field, entry]) =>
          [field, {status:entry.status, destination:entry.destination}])
      ) : null;
      const allLanded = board && Object.values(landing).every(entry => entry.status === "ready");
      const customerLanded = Boolean(board && ['clerkUserId','clerkIssuer'].every(key => board.groups.customer[key]?.status === 'ready'));
      const profileLanded = Boolean(board && ['registeredEmail','registeredName'].every(key => board.groups.customer[key]?.status === 'ready'));
      console.info("AJINE_CUSTOMER_PROFILE_GATHERING", JSON.stringify({emailReady:board?.groups.customer.registeredEmail.status === 'ready',nameReady:board?.groups.customer.registeredName.status === 'ready'}));
      if(customerLanded) console.info("AJINE_CUSTOMER_GATHERING_PASS", JSON.stringify({slots:2,stored:false}));
      json(res, result.ok ? 200 : 422, result.ok
        ? {ok:true, schema_version:1, validated:true, customer_slots_landed:customerLanded, customer_profile_landed:profileLanded,
          pipeline:"pipeline_1", gathering_board_version:board.version,
          gathering_board_mode:board.mode,
          registration_slots:landing, all_six_slots_landed:allLanded,
          stored:false, payment_verified:false, minted:false,
          ownership_delivery:false}
        : {ok:false, error:result.error, field:result.field});
      return;
    }
    if (path === '/api/integrations/registration/preview') {
      if (req.method !== 'POST') {
        res.writeHead(405, { Allow: 'POST' }); res.end(); return;
      }
      if (!PREVIEW_ENABLED || !PREVIEW_TOKEN || PREVIEW_TOKEN.length < 32) {
        json(res, 503, { error:'preview_disabled' }); return;
      }
      if (!authorized(req)) { json(res, 401, { error:'unauthorized' }); return; }
      let body;
      try { body = await readJson(req); }
      catch (error) { json(res, error.http || 400, { error:error.message }); return; }
      const result = previewRegistration(body);
      json(res, result.ok ? 200 : 422, result);
      return;
    }
    if (path === '/api/pipeline2/jingles/registered') {
      if(req.method!=='POST'){json(res,405,{ok:false});return;}
      const expected=process.env.AJINE_PIPELINE2_CONNECTION_TOKEN;
      const supplied=Buffer.from(String(req.headers.authorization||'').replace(/^Bearer /,''));
      if(!expected||expected.length<32||supplied.length!==Buffer.byteLength(expected)||!timingSafeEqual(supplied,Buffer.from(expected))||!String(req.headers.authorization||'').startsWith('Bearer ')){json(res,401,{ok:false});return;}
      res.setHeader('Cache-Control','no-store');
      try{
        let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096){json(res,413,{ok:false});return;}}
        const {recipientId}=JSON.parse(raw);
        if(typeof recipientId!=='string'||!recipientId||recipientId.length>200){json(res,400,{ok:false});return;}
        const token=process.env.AJINE_DIRECTUS_TOKEN;
        if(!token)throw Error('configuration');
        const jingles=[];const seen=new Set();
        for(let offset=0;;offset+=100){
          const u=new URL('https://directus-on-nft.onrender.com/items/Jingle_Registry');
          u.searchParams.set('filter[current_owner_reference][_eq]',recipientId);
          u.searchParams.set('filter[registration_status][_eq]','available');
          u.searchParams.set('fields','jingle_id,current_owner_reference,registration_status');
          u.searchParams.set('sort','jingle_id');u.searchParams.set('limit','100');u.searchParams.set('offset',String(offset));
          const response=await fetch(u,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
          if(!response.ok)throw Error('registry');
          const rows=(await response.json()).data;
          if(!Array.isArray(rows)||rows.length>100)throw Error('rows');
          for(const row of rows){
            if(row.current_owner_reference!==recipientId||row.registration_status!=='available'||!/^AJINE-JINGLE-[A-F0-9]{64}$/.test(row.jingle_id)||seen.has(row.jingle_id))throw Error('identity');
            seen.add(row.jingle_id);jingles.push({jingleId:row.jingle_id});
          }
          if(rows.length<100)break;
          if(offset>=9900)throw Error('capacity');
        }
        json(res,200,{ok:true,schemaVersion:1,destination:'swag',registryConfirmed:true,jingles});return;
      }catch{json(res,503,{ok:false});return;}
    }
    if (req.method !== 'GET') {
      res.writeHead(405, { Allow: 'GET' });
      res.end();
      return;
    }
    if(path==='/api/public/nft/scan-validate'){
      res.setHeader('Cache-Control','no-store');
      const origin=String(req.headers.origin||'');
      const origins=['https://ajinenft.online','https://www.ajinenft.online',
        'https://ajinenft-web.onrender.com','https://nft-h8lv.onrender.com'];
      if(origin&&origins.includes(origin)){
        res.setHeader('Access-Control-Allow-Origin',origin);
        res.setHeader('Vary','Origin');
      }else if(origin){json(res,403,{ok:false,error:'origin_not_allowed'});return;}
      try{
        const value=new URL(req.url,'http://localhost').searchParams.get('id');
        const result=await validateNftScan(value);
        json(res,result.ok?200:422,result);
      }catch{
        console.warn('AJINE_PUBLIC_NFT_SCANNER_HELD');
        json(res,503,{ok:false,error:'validation_unavailable'});
      }
      return;
    }
    if (path === '/healthz') {
      json(res, 200, { status: 'ok' });
      return;
    }
    if (path === '/api/nft/polygon/landing-test') {
      // Isolated synthetic mapping test. No RPC proof, mint, storage or release.
      const record = {registration_id:'PING-REG-001',album_id:'ALBUM-BETA-PING',album_copy_number:'COPY-BETA-PING'};
      const fixture = {verified:true,chainId:80002,registrationId:record.registration_id,
        albumId:record.album_id,copyNumber:record.album_copy_number,
        contractAddress:'0x'+'1'.repeat(40),verifiedWallet:'0x'+'2'.repeat(40),
        transactionHash:'0x'+'3'.repeat(64),tokenId:'1'};
      const registration = {verified:true,record};
      const board = buildNftGatheringBoard({verifiedRegistration:registration,verifiedPolygon:fixture});
      const expected = {network:'polygon-amoy',contractAddress:fixture.contractAddress,
        tokenId:fixture.tokenId,mintTransactionHash:fixture.transactionHash,verifiedWallet:fixture.verifiedWallet};
      const slots = Object.fromEntries(Object.entries(expected).map(([key,value])=>[key,
        board.groups.polygon[key].status==='ready' && board.groups.polygon[key].value===value]));
      const rejects = patch => {try {buildNftGatheringBoard({verifiedRegistration:registration,
        verifiedPolygon:{...fixture,...patch}});return false;} catch {return true;}};
      const guards = {wrongChain:rejects({chainId:137}),wrongCopy:rejects({copyNumber:'OTHER'}),
        wrongAlbum:rejects({albumId:'OTHER'}),wrongRegistration:rejects({registrationId:'OTHER'}),
        unverified:rejects({verified:false}),invalidHash:rejects({transactionHash:'invalid'})};
      const passed = [...Object.values(slots),...Object.values(guards)].every(Boolean);
      json(res,passed?200:503,{passed,fixtureOnly:true,slots,guards,polygonProofVerified:false,
        minted:false,stored:false,delivered:false});
      return;
    }
    if (path === '/api/nft/registration/landing-test') {
      // Synthetic board-to-registration mapping only; never authorize release.
      const registration={registration_id:'PING-REG-001',album_id:'ALBUM-BETA-PING',
        album_copy_number:'COPY-BETA-PING',registered_owner_id:'FIXTURE-OWNER',
        purchase_transaction_id:'FIXTURE-TX',registration_date:'2026-01-01T00:00:00Z'};
      const fixture={verified:true,chainId:80002,registrationId:registration.registration_id,
        albumId:registration.album_id,copyNumber:registration.album_copy_number,
        contractAddress:'0x'+'1'.repeat(40),verifiedWallet:'0x'+'2'.repeat(40),
        transactionHash:'0x'+'3'.repeat(64),tokenId:'1'};
      const board=buildNftGatheringBoard({verifiedRegistration:{verified:true,record:registration},verifiedPolygon:fixture});
      const p=board.groups.polygon;
      const polygon={verified:Object.values(p).every(s=>s.status==='ready'),chainId:80002,
        contractAddress:p.contractAddress.value,tokenId:p.tokenId.value,transactionHash:p.mintTransactionHash.value,verifiedWallet:p.verifiedWallet.value};
      const packet=assemblePipeline1OwnershipReturn({registration,
        purchase:{transactionId:registration.purchase_transaction_id,albumId:registration.album_id,
          orderNumber:'FIXTURE-ORDER',pricePaidCents:999,currency:'USD'},
        ownership:{registrationId:board.identity.registrationId,albumId:board.identity.albumId,
          copyNumber:board.identity.copyNumber,ownerId:registration.registered_owner_id,ownershipKey:'FIXTURE-KEY'},
        polygon,synthetic:true,registrationAuthorized:false,polygonProofVerified:false});
      const checks={destination:packet.destination==='thirdparty.registration.board.nftReturn',
        identity:packet.identity.registrationId===registration.registration_id && packet.identity.albumId===registration.album_id && packet.identity.copyNumber===registration.album_copy_number,
        network:packet.nft.network===p.network.value,contractAddress:packet.nft.contractAddress===p.contractAddress.value,
        tokenId:packet.nft.tokenId===p.tokenId.value,transactionHash:packet.nft.transactionHash===p.mintTransactionHash.value,
        releaseHeld:packet.releaseAuthorized===false && packet.status==='hold' && packet.nft.ownershipConfirmed===false};
      checks.verifiedWallet=packet.nft.verifiedWallet===p.verifiedWallet.value;
      const passed=Object.values(checks).every(Boolean);
      const token=process.env.AJINE_PIPELINE1_RETURN_TOKEN;
      if (!passed || !token || token.length<32 || process.env.AJINE_PIPELINE1_RETURN_ENABLED!=='true') {
        json(res,503,{passed:false,fixtureOnly:true,checks,reason:'mapping_or_return_configuration',stored:false,delivered:false});return;
      }
      const response=await fetch('https://stripe-beta.onrender.com/api/registration/pipeline1/return',{
        method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({originalRegistration:registration,returnPackage:packet}),signal:AbortSignal.timeout(10000)});
      const receipt=await response.json().catch(()=>null);
      const landed=response.ok && receipt?.received===true && receipt?.validated===true &&
        receipt?.registrationMatched===true && receipt?.stored===false && receipt?.delivered===false &&
        receipt?.nftFieldsReceived===true && receipt?.directusWriteTest?.passed===true && receipt?.directusWriteTest?.rolledBack===true;
      json(res,landed?200:503,{passed:landed,fixtureOnly:true,checks,verifiedWalletForwarded:checks.verifiedWallet,
        registrationReceiverContacted:true,registrationReceiverConfirmed:response.ok && receipt?.registrationMatched===true && receipt?.nftFieldsReceived===true,directusWriteTest:receipt?.directusWriteTest??null,upstreamStatus:response.status,stored:false,delivered:false});
      return;
    }
    if (path === '/api/nft/return/ping') {
      // Contract-only synthetic return ping: no third-party delivery or page rendering.
      json(res, 200, pingMyCollectionReturn());
      return;
    }
    if (path === '/api/nft/pipeline/ping') {
      // Synthetic in-memory fixture + live read-only RPC. Never an ownership proof.
      const result = await pingNftPipeline();
      json(res, result.passed ? 200 : 503, result);
      return;
    }
    if (path === '/api/nft/burn-board/polygon-status') {
      if (req.method !== 'GET') { json(res,405,{error:'method_not_allowed'}); return; }
      // Public, data-free network status only; no wallet, token or transaction access.
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cache-Control', 'no-store');
      const status = await readPolygonAmoyStatus();
      json(res,status.connected ? 200 : 503,{connected:status.connected === true,chain_id:status.chain_id ?? null,block_number:status.block_number ?? null,burn_enabled:false});
      return;
    }
    if (path === '/api/polygon/status') {
      // Read-only browser status for the explicitly approved third-party site.
      // A missing/unapproved Origin receives no CORS permission.
      const allowedOrigin = betaSignalCors(req.headers.origin);
      if (allowedOrigin) {
        res.setHeader('Access-Control-Allow-Origin', allowedOrigin);
        res.setHeader('Vary', 'Origin');
      }
      const status = await readPolygonAmoyStatus();
      json(res, status.connected ? 200 : 503, status);
      return;
    }
    if (path === '/api/directus/characters/layer-two/live-test') {
      if (process.env.AJINE_CHARACTER_DRY_RUN_ENABLED !== 'true') { json(res,503,{error:'dry_run_disabled'}); return; }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      const result=await inspectLayerTwoLiveConnection({token:TOKEN});
      json(res,result.ok?200:503,result);
      return;
    }
    if (path === '/api/directus/characters/dry-run') {
      if (req.method !== 'GET') { json(res,405,{error:'method_not_allowed'}); return; }
      if (process.env.AJINE_CHARACTER_DRY_RUN_ENABLED !== 'true') { json(res,503,{error:'dry_run_disabled'}); return; }
      if (!authorized(req)) { json(res,401,{error:'unauthorized'}); return; }
      const result = await inspectCharacterLibrary({token:TOKEN});
      json(res,result.ok?200:503,result);
      return;
    }
    if (path === '/api/directus/status') {
      const status = await checkDirectus();
      json(res, status.connected ? 200 : 503, status);
      return;
    }
    json(res, 404, { error: 'not_found' });
  } catch {
    json(res, 500, { error: 'server_error' });
  }
}).listen(PORT, '0.0.0.0', () => {
  console.log('AJINE NFT API listening on port ' + PORT);
  startArenaRoomReservationWorker();
  startReservedArenaDropWorker();
  startArenaScheduledManufacturing();

// Legacy scheduled quantity injection is retired. Serial dilution is independent and operator-submitted.

  startArenaMacroPurchaseOrderWorker();
  startAlbumArenaMintWorker();
  startAlbumStandardMintWorker();
  // Original-mystery worker stays OFF unless three explicit gates, database
  // prerequisites, approved odds and scoped credentials all pass.
  void startVerifiedMacroOriginalWorker().then(result=>{
    console.info('MACRO_ORIGINAL_STARTUP',result.status);
  }).catch(error=>{
    console.warn('MACRO_ORIGINAL_STARTUP_HELD',/^[A-Z][A-Z0-9_]{2,100}$/.test(error?.message??'')?error.message:'UNCLASSIFIED');
  });
  startAlbumArenaJsonSync();
  startAlbumReleaseOutboundSync();
  startCommercialReleaseModeMirror();
  import('./albumBackAutomation.mjs').then(m=>m.startAlbumBackAutomation()).catch(()=>console.error('AJINE_ALBUM_BACK_START_HELD'));
  // Explicit operator-triggered recovery; no HTTP exposure or burn execution.
  if(process.env.AJINE_JINGLE_REGISTRATION_RESERVATION_ID){
    import('./pipeline2JingleRegistration.mjs')
      .then(m=>m.registerProcessedJingles({reservationId:process.env.AJINE_JINGLE_REGISTRATION_RESERVATION_ID}))
      .then(output=>console.info('AJINE_JINGLE_REGISTRATION_PASS',JSON.stringify({count:output.jingles.length,registryConfirmed:output.registryConfirmed})))
      .catch(e=>console.error('AJINE_JINGLE_REGISTRATION_HELD',/^JINGLE_[A-Z_]+$/.test(e.message)?e.message:'INTERNAL_ERROR'));
  }
  if(process.env.AJINE_JINGLE_REGISTRY_DATABASE_URL||process.env.AJINE_JINGLE_REGISTRY_KEY){
    import('./pipeline2PrivateJingleRegistry.mjs').then(m=>m.verifyPrivateJingleRegistry(process.env))
      .then(()=>console.info('AJINE_PRIVATE_REGISTRY_CONNECTION_PASS'))
      .catch(()=>console.error('AJINE_PRIVATE_REGISTRY_CONNECTION_FAIL'));
  }
});
