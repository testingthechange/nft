import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
import {readLayerTwoCharacterLibrary} from './layerTwoCharacterLibraryDirectus.mjs';
import {generateMysteryCardBack} from './mysteryCardBackGenerator.mjs';
// Explicit preview lane, never a finalized rarity receipt.
export async function gatherMysteryCardPreview({verifiedRegistration},{readLibrary=readLayerTwoCharacterLibrary}={}){
 const board=buildNftGatheringBoard({verifiedRegistration});
 const {registrationId,albumId,copyNumber}=board.identity;
 if(board.mode!=='verified_projection'||![registrationId,albumId,copyNumber].every(v=>typeof v==='string'&&v.trim()))throw Error('VERIFIED_REGISTRATION_REQUIRED');
 const library=await readLibrary();
 const c=library.ok&&library.characters.find(c=>c.characterCode==='AJINE-01');
 if(!c||c.status!=='draft'||(typeof c.description!=='string'||!c.description.trim()))throw Error('DRAFT_HELLO_REQUIRED');
 const back=generateMysteryCardBack(c);
 const preview=Object.freeze({registrationId,albumId,copyNumber,characterCode:c.characterCode,front:Object.freeze({text:c.description,artworkFileId:c.artworkFileId}),back,preview:true,assigned:false,finalized:false,persisted:false});
 return Object.freeze({...board,groups:Object.freeze({...board.groups,albumRarity:Object.freeze({...board.groups.albumRarity,mysteryCardPreview:preview})})});
}
