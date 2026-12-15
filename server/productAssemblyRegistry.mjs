import {assembleProductArtwork} from './productAssemblyBoard.mjs';
// Caller owns transaction. Existing preview rows are preserved unless identity matches.
export async function storeProductAssembly(db,{board,readArtwork}={}){
 const a=await assembleProductArtwork(db,{board,readArtwork});
 const m=a.mystery;
 if(![m.pairSha256,m.frontSha256,m.backSha256].every(v=>/^[a-f0-9]{64}$/.test(v??'')))throw Error('ASSEMBLY_HASH_INVALID');
 await db.query("SELECT pg_advisory_xact_lock(hashtext($1))",['assembly:'+a.registrationId]);
 const reg=(await db.query('SELECT album_id,album_copy_number FROM public."Abum_Registration" WHERE registration_id=$1 AND registration_status=$2',[a.registrationId,'verified'])).rows;
 if(reg.length!==1||reg[0].album_id!==a.albumId||reg[0].album_copy_number!==a.copyNumber)throw Error('ASSEMBLY_REGISTRATION_MISMATCH');
 const values=[a.registrationId,a.albumId,a.copyNumber,m.characterCode,m.assignmentRef,m.releaseId,m.rarityTier,m.pairSha256,m.frontSha256,m.backSha256];
 const fields=['registration_id','album_id','copy_number','character_code','assignment_ref','release_code','rarity_tier','artwork_pair_sha256','front_sha256','back_sha256'];
 const prior=(await db.query('SELECT * FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1 FOR UPDATE',[a.registrationId])).rows;
 if(prior.length>1)throw Error('ASSEMBLY_DUPLICATE_REGISTRY');
 if(prior.length){
  const p=prior[0];
  if(!fields.every((k,i)=>p[k]===values[i])||p.assembly_status!=='verified')throw Error('ASSEMBLY_EXISTING_RECORD_CONFLICT');
 }else{
  await db.query('INSERT INTO public."Mystery_Card_Preview_Registry" (id,'+fields.join(',')+',assembly_status) VALUES (gen_random_uuid(),'+values.map((_,i)=>'$'+(i+1)).join(',')+",'verified')",values);
 }
 const frontRef=board.groups.macroMystery.frontArtwork.value;
 const frontId=/^directus-file:([0-9a-f-]{36})$/i.exec(frontRef)?.[1];
 if(!frontId)throw Error('ASSEMBLY_FRONT_FILE_REQUIRED');
 const linked=(await db.query('SELECT id::text FROM public.directus_files WHERE id=$1::uuid',[frontId])).rows;
 if(linked.length!==1||linked[0].id!==frontId)throw Error('ASSEMBLY_FRONT_FILE_MISSING');
 await db.query('UPDATE public."Mystery_Card_Preview_Registry" SET front_image=$2 WHERE registration_id=$1 AND (front_image IS NULL OR front_image=$2)',[a.registrationId,frontId]);
 const backRef=board.groups.macroMystery.backArtwork.value;
 const backId=/^directus-file:([0-9a-f-]{36})$/i.exec(backRef)?.[1]??null;
 const backSvg=backId?null:m.backBytes.toString('utf8');
 if(backId){
  const linkedBack=(await db.query('SELECT id::text FROM public.directus_files WHERE id=$1::uuid',[backId])).rows;
  if(linkedBack.length!==1||linkedBack[0].id!==backId)throw Error('ASSEMBLY_BACK_FILE_MISSING');
 }else if(backSvg!==backRef||!backSvg.trimStart().startsWith('<svg'))throw Error('ASSEMBLY_BACK_ARTWORK_INVALID');
 await db.query('UPDATE public."Mystery_Card_Preview_Registry" SET back_image=$2,back_artwork=$3,artwork_sha256=$4 WHERE registration_id=$1 AND (back_image IS NULL OR back_image=$2) AND (back_artwork IS NULL OR back_artwork=$3) AND (artwork_sha256 IS NULL OR artwork_sha256=$4)',[a.registrationId,backId,backSvg,m.backSha256]);
 const rows=(await db.query('SELECT * FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1',[a.registrationId])).rows;
 if(rows.length!==1||!fields.every((k,i)=>rows[0][k]===values[i])||rows[0].assembly_status!=='verified'||rows[0].front_image!==frontId||rows[0].back_image!==backId||rows[0].back_artwork!==backSvg||rows[0].artwork_sha256!==m.backSha256)throw Error('ASSEMBLY_REGISTRY_READBACK_FAILED');
 return {registrationId:a.registrationId,assignmentRef:m.assignmentRef,registryVerified:true,inventoryChanged:false,deliveryAuthorized:false};
}
