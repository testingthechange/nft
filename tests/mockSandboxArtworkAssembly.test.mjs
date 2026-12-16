import test from 'node:test';
import assert from 'node:assert/strict';
import {SANDBOX_REPAIR as s} from '../server/repairSandboxDilutionMetadata.mjs';
import {assembleStoredMysteryArtwork,assembleSandboxMockMysteryArtwork} from '../server/productAssemblyArtwork.mjs';
import {readSandboxMockAsset,runSandboxMockArtworkAssembly} from '../server/macro/mockSandboxArtworkAssembly.mjs';
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGNgZGIGAAAOAAfXb+R4AAAAAElFTkSuQmCC','base64');
const jpeg=Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwGiiimI//2Q==','base64');
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const rarities={'Legendary':1,'Ultra Rare':4,'Medium Rare':10,'Rare':25,'Uncommon':60};
function fixture(){
 const confirmation={allocation_status:'confirmed',macro_transfer_ref:s.eventId,scheduler_enabled:false,confirmed_inventory_qty:100,requested_inventory_qty:100,posted_quantity:100,journal_lines:7,common_credits:100,destination_debits:100,historical_lineage_rows:0};
 const releases=Object.entries(rarities).map(([rarity,quantity],i)=>{
  const character_code='SBX-0'+(i+1),release_code=character_code+'-R1',prefix=s.collectionCode+'-'+release_code;
  return {release_id:uuid(i+1),release_code,character_code,collection_rarity:rarity,rarity_tier:rarity,quantity,supply_quantity:quantity,
   collection_serial_prefix:prefix,collection_serial_first:prefix+'-000000001',collection_serial_last:prefix+'-'+String(quantity).padStart(9,'0'),collection_serial_count:quantity,
   release_artwork:uuid(i+10),front_artwork:uuid(i+10),back_artwork:uuid(i+20),front_type:'image/png',back_type:'image/jpeg',front_bytes:png.length,back_bytes:jpeg.length,
   status:'draft',distribution_enabled:false,collection_distribution_enabled:false,reserved_count:0,confirmed_count:0};
 });
 const files=new Map(releases.flatMap(r=>[[r.front_artwork,{type:r.front_type,bytes:png}],[r.back_artwork,{type:r.back_type,bytes:jpeg}]]));
 const calls=[];
 return {state:{confirmation,releases},calls,fetcher:async(url,opts)=>{
  assert.ok(url.startsWith('https://directus-on-nft.onrender.com/assets/'));assert.equal(opts.redirect,'error');assert.equal(opts.headers.Authorization,'Bearer mock-token');
  const id=url.split('/').at(-1);calls.push(id);
  const f=files.get(id);return new Response(f.bytes,{headers:{'content-type':f.type}});
 }};
}
test('loads the ten actual fixture image bodies and assembles all 100 mock products with one fetch per file',async()=>{
 const f=fixture(),before=structuredClone(f.state);
 const r=await runSandboxMockArtworkAssembly(f.state,{fetcher:f.fetcher,token:'mock-token',random:()=>0});
 assert.equal(f.calls.length,10);assert.equal(new Set(f.calls).size,10);
 assert.equal(r.actualFilesFetched,10);assert.equal(r.verifiedArtworkPairs,5);assert.equal(r.mockProductsAssembled,100);
 assert.equal(r.frontImagesAttached,100);assert.equal(r.backImagesAttached,100);assert.equal(r.artworkBytesFetched,true);assert.equal(r.deliveryAuthorized,false);
 assert.equal(r.minted,false);assert.equal(r.productionPullVerified,false);assert.equal(r.additionalMacroUnits,0);assert.deepEqual(r.rarityCounts,rarities);
 assert.deepEqual(f.state,before);
});
test('blocks incorrect content types, truncated bytes, wrong image signatures, and production identities',async()=>{
 const f=fixture(),id=f.state.releases[0].front_artwork;
 const args={id,type:'image/png',expectedBytes:png.length,token:'mock-token'};
 await assert.rejects(readSandboxMockAsset({...args,fetcher:async()=>new Response(png,{headers:{'content-type':'text/html'}})}),/HTTP_READ_FAILED/);
 await assert.rejects(readSandboxMockAsset({...args,fetcher:async()=>new Response(png.subarray(0,-1),{headers:{'content-type':'image/png'}})}),/BYTES_INVALID/);
 await assert.rejects(readSandboxMockAsset({...args,fetcher:async()=>new Response(Buffer.alloc(png.length),{headers:{'content-type':'image/png'}})}),/BYTES_INVALID/);
 const values={assignmentRef:'SANDBOX-PHARAOHS-SBX-01-R1-000000001',releaseId:'SBX-01-R1',characterCode:'SBX-01',rarityTier:'Legendary',macroIntakeRarity:'Common',frontArtwork:id,backArtwork:uuid(20)};
 const identity={registrationId:'MOCK-REG',albumId:'MOCK-ALBUM',copyNumber:'MOCK-COPY'};
 const board={mode:'mock_sandbox_projection',identity,groups:{macroMystery:Object.fromEntries(Object.entries(values).map(([k,value])=>[k,{status:'ready',value}]))}};
 const never=()=>{throw Error('MUST_NOT_READ');};
 await assert.rejects(assembleStoredMysteryArtwork(null,{board,readArtwork:never}),/VERIFIED_GATHERING_REQUIRED/);
 await assert.rejects(assembleStoredMysteryArtwork({query:async()=>({rows:[]})},{board:{...board,mode:'verified_projection'},readArtwork:never}),/MACRO_REPLACEMENT_NOT_ASSIGNED/);
 await assert.rejects(assembleSandboxMockMysteryArtwork({board:{...board,identity:{...identity,registrationId:'42'}},readArtwork:never}),/MOCK_IDENTITY_REQUIRED/);
 await assert.rejects(assembleSandboxMockMysteryArtwork({board,readArtwork:async()=>({cardSerialId:'WRONG'})}),/IDENTITY_MISMATCH/);
});
