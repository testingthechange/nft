import {createHash} from 'node:crypto';
import {mysteryPreviewRequired} from './mysteryPreviewMetadata.mjs';
import {readVerifiedBetaMetadata} from './nftBetaMetadataReadback.mjs';
const hash=s=>createHash('sha256').update(s).digest('hex');
export async function readMysteryPreviewExport(db,r,{env=process.env,verify=readVerifiedBetaMetadata}={}){
 const identity={registrationId:r.registration_id,albumId:r.album_id,copyNumber:r.album_copy_number};
 const {rows}=await db.query('SELECT * FROM public."Mystery_Card_Preview_Registry" WHERE registration_id=$1',[identity.registrationId]);
 if(!rows.length){if(mysteryPreviewRequired(identity.registrationId,env))throw Error('EXPORT_MYSTERY_PREVIEW_MISSING');return null;}
 if(rows.length!==1)throw Error('EXPORT_MYSTERY_PREVIEW_AMBIGUOUS');
 const p=rows[0];
 if(p.album_id!==identity.albumId||p.copy_number!==identity.copyNumber||p.status!=='test_preview'||p.character_code!=='AJINE-01'||p.front_text!=='Hello'||p.front_image!==null||p.design_template!=='mystery-back-preview-v1'||typeof p.back_artwork!=='string'||hash(p.back_artwork)!==p.artwork_sha256)throw Error('EXPORT_MYSTERY_PREVIEW_MISMATCH');
 const commitment={schemaVersion:'ajine.mystery-preview-metadata.v1',characterCode:p.character_code,frontSha256:hash(p.front_text),backSha256:p.artwork_sha256,template:p.design_template,preview:true,assigned:false,finalized:false};
 // Legacy previews are not represented as bound to previously minted NFTs.
 const metadataBound=mysteryPreviewRequired(identity.registrationId,env);
 if(metadataBound)await verify({metadataUri:r.metadata_url,identity,expectedMystery:commitment});
 return {...identity,...commitment,front:{text:p.front_text,artworkFileId:p.front_image},back:{svg:p.back_artwork},metadataBound,metadataUri:r.metadata_url};
}
