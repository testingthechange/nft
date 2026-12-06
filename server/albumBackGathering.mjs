import {buildNftGatheringBoard} from './nftGatheringBoard.mjs';
import {readAlbumBackManifest} from './albumBackManifestProjection.mjs';
// Internal read-only assembly. Caller supplies existing trusted registration evidence.
// No writes, new registration, generator execution or public endpoint.
export async function gatherAlbumBackArtwork({verifiedRegistration,verifiedPolygon=null,verifiedExport=null},{fetcher=fetch}={}){
 const input={verifiedRegistration,verifiedPolygon,verifiedExport};
 const board=buildNftGatheringBoard(input);
 const artwork=await readAlbumBackManifest(board,{fetcher});
 return buildNftGatheringBoard({...input,verifiedAlbumArtwork:artwork});
}
