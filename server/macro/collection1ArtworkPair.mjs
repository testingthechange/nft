import {createHash} from 'node:crypto';
import {generateMysteryCardBack} from '../mysteryCardBackGenerator.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
const valid=v=>typeof v==='string'&&v.trim().length>0;
const digest=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
export function pairCollection1Artwork({collectionCode,characterCode,characterName,description,frontArtwork,frontSha256,customBackArtwork,customBackSha256,artworkVersion}={}){
 if(collectionCode!=='STREET-PHARAOHS'||![characterCode,characterName,frontArtwork,artworkVersion].every(valid)||!digest(frontSha256))throw Error('COLLECTION1_ARTWORK_IDENTITY_REQUIRED');
 const custom=customBackArtwork!=null||customBackSha256!=null;
 if(custom&&(!valid(customBackArtwork)||!digest(customBackSha256)))throw Error('CUSTOM_BACK_ARTWORK_INCOMPLETE');
 const generated=custom?null:generateMysteryCardBack({characterCode,characterName,description,collectionArtwork:true});
 const pair={collectionCode,characterCode,artworkVersion,frontArtwork,frontSha256,backArtwork:custom?customBackArtwork:generated.svg,backSha256:custom?customBackSha256:generated.artworkSha256,backSource:custom?'custom':'generated'};
 return Object.freeze({...pair,pairSha256:hash(JSON.stringify(pair)),published:false});
}
