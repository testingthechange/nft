import {createHash} from 'node:crypto';
import {gatherMysteryCardPreview} from './mysteryCardPreviewGathering.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
export async function gatherRegisteredMysteryPreview(input,{token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN,fetcher=fetch,readLibrary}={}){
 if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
 const board=await gatherMysteryCardPreview(input,{readLibrary});
 const p=board.groups.albumRarity.mysteryCardPreview;
 const body={registration_id:p.registrationId,album_id:p.albumId,copy_number:p.copyNumber,character_code:p.characterCode,front_text:p.front.text,front_image:p.front.artworkFileId??null,back_image:null,back_artwork:p.back.svg,artwork_sha256:p.back.artworkSha256,status:'test_preview',design_template:p.back.template};
 const base='https://directus-on-nft.onrender.com/items/Mystery_Card_Preview_Registry';
 const url=new URL(base);url.searchParams.set('filter[registration_id][_eq]',p.registrationId);url.searchParams.set('limit','2');
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 const opts={headers,redirect:'error',signal:AbortSignal.timeout(20000)};
 async function read(){
  const r=await fetcher(url,opts);if(!r.ok)throw Error('PREVIEW_READ_FAILED');
  const rows=(await r.json()).data;
  if(!Array.isArray(rows)||rows.length>1)throw Error('PREVIEW_AMBIGUOUS');
  const row=rows[0];if(!row)return null;
  if(Object.keys(body).some(k=>row[k]!==body[k])||hash(row.back_artwork)!==row.artwork_sha256)throw Error('PREVIEW_MISMATCH');
  return row;
 }
 let row=await read();
 if(!row){await fetcher(base,{...opts,method:'POST',body:JSON.stringify(body)});row=await read();}
 if(!row)throw Error('PREVIEW_WRITE_UNCONFIRMED');
 const packet={...p,front:{text:row.front_text,artworkFileId:row.front_image},back:{svg:row.back_artwork,artworkSha256:row.artwork_sha256,template:row.design_template,preview:true},registryStored:true,persisted:false,assigned:false,finalized:false,destinations:{cover:'lower_left',artifact:'front_back'}};
 return {...board,groups:{...board.groups,albumRarity:{...board.groups.albumRarity,mysteryCardPreview:packet}}};
}
