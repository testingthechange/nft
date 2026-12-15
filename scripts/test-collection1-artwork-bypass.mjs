import {createHash} from 'node:crypto';
import {createBlock1Collection1Source} from '../server/macro/block1Collection1Source.mjs';
import {pairCollection1Artwork} from '../server/macro/collection1ArtworkPair.mjs';
import {collection1CardSerialId} from '../server/collections/collection1Serials.mjs';
if(process.argv.slice(2).length)throw Error('TEST_ONLY_NO_ARGUMENTS');
const hash=v=>createHash('sha256').update(v).digest('hex');
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const snapshot=await createBlock1Collection1Source()();
const token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token)throw Error('DIRECTUS_TOKEN_REQUIRED');
const cards=[];
for(const release of snapshot.releases){
 const q=new URLSearchParams({fields:'character_code,character_name,description,master_collection.collection_code','filter[character_code][_eq]':release.characterCode,'filter[master_collection][collection_code][_eq]':'STREET-PHARAOHS',limit:'2'});
 const response=await fetch('https://directus-on-nft.onrender.com/items/AJINE_Characters?'+q,{headers:{Authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error('CHARACTER_READ_FAILED');
 const rows=(await response.json()).data;
 if(rows?.length!==1||rows[0].character_code!==release.characterCode||rows[0].master_collection?.collection_code!=='STREET-PHARAOHS')throw Error('CHARACTER_IDENTITY_MISMATCH');
 const c=rows[0],name=c.character_name?.trim()||release.characterCode;
 const front='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#ddd"/><g text-anchor="middle" font-size="24"><text x="300" y="350">TEST ONLY</text><text x="300" y="450">'+esc(name)+'</text><text x="300" y="550">TEMPORARY FRONT</text></g></svg>';
 const pair=pairCollection1Artwork({collectionCode:'STREET-PHARAOHS',characterCode:release.characterCode,characterName:name,description:c.description?.trim()||'Test preview',frontArtwork:front,frontSha256:hash(front),artworkVersion:'TEST-ONLY-v1'});
 if(hash(pair.frontArtwork)!==pair.frontSha256||hash(pair.backArtwork)!==pair.backSha256)throw Error('TEST_ARTWORK_HASH_MISMATCH');
 cards.push({characterCode:release.characterCode,serial:'TEST-ONLY-'+collection1CardSerialId({releaseCode:release.releaseCode,sequence:1}),frontVerified:true,backVerified:true,backSource:pair.backSource});
}
console.log(JSON.stringify({testOnly:true,verifiedPairs:cards.length,cards,serialBindingsChanged:false,inventoryChanged:false,nftPushed:false},null,2));
