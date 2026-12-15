import {createHash} from 'node:crypto';
const hash=v=>createHash('sha256').update(v).digest('hex');
export function verifyTestFourArtworkPackage({identity,album,mystery}={}){
 const keys=['registrationId','albumId','copyNumber'];
 if(!keys.every(k=>typeof identity?.[k]==='string'&&identity[k].trim()&&album?.[k]===identity[k]&&mystery?.[k]===identity[k]))throw Error('PACKAGE_IDENTITY_MISMATCH');
 if(mystery.testOnly!==true||!mystery.serial?.startsWith('TEST-ONLY-'))throw Error('TEST_ONLY_MYSTERY_REQUIRED');
 const sides={albumFront:album.front,albumBack:album.back,mysteryFront:mystery.front,mysteryBack:mystery.back};
 const artwork={};
 for(const [key,side] of Object.entries(sides)){
  if(!Buffer.isBuffer(side?.bytes)||!side.bytes.length||hash(side.bytes)!==side.sha256)throw Error('PACKAGE_ARTWORK_HASH_MISMATCH');
  artwork[key]={sha256:side.sha256,byteLength:side.bytes.length};
 }
 return Object.freeze({testOnly:true,...identity,serial:mystery.serial,artwork,fullNftPackageVerified:true,mintAuthorized:false,nftPushed:false,inventoryChanged:false});
}
