import {randomInt} from 'node:crypto';

// Collection 1 owns the draw pool. Global Edition One is not a selection input.
// This pure selector does not grant distribution permission or mutate inventory.
export function selectStreetPharaohCard({snapshot,draw=randomInt}={}){
 if(snapshot?.schemaVersion!=='macro.street-pharaohs.inventory.v1'
  ||snapshot.collectionCode!=='STREET-PHARAOHS'
  ||snapshot.inventoryChanged!==false
  ||snapshot.distributionAuthorized!==false
  ||!Array.isArray(snapshot.releases))throw Error('INVALID_STREET_PHARAOHS_SNAPSHOT');
 const base={schemaVersion:'macro.street-pharaohs.selection.v1',status:'inventory_unavailable',
  selectedReleaseId:null,rarityTier:null,simulation:true,inventoryChanged:false,reservationAuthorized:false};
 if(snapshot.active!==true)return {...base,status:'distribution_disabled'};
 let total=0;const seen=new Set();
 for(const release of snapshot.releases){
  if(typeof release.releaseId!=='string'||! /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(release.releaseId)
   ||seen.has(release.releaseId)||typeof release.rarityTier!=='string'||!release.rarityTier.trim()
   ||!Number.isSafeInteger(release.available)||release.available<=0)throw Error('INVALID_STREET_PHARAOHS_RELEASE');
  seen.add(release.releaseId);total+=release.available;
  if(!Number.isSafeInteger(total)||total>=2**48)throw Error('INVALID_STREET_PHARAOHS_QUANTITY');
 }
 if(!total)return base;
 let index=draw(total);
 if(!Number.isSafeInteger(index)||index<0||index>=total)throw Error('INVALID_STREET_PHARAOHS_DRAW');
 for(const release of [...snapshot.releases].sort((a,b)=>a.releaseId.localeCompare(b.releaseId))){
  if(index<release.available)return {...base,status:'selected',
   selectedReleaseId:release.releaseId,rarityTier:release.rarityTier,totalAvailableAtRead:total};
  index-=release.available;
 }
 throw Error('STREET_PHARAOHS_SELECTION_INVARIANT');
}
