import {planMicroCopySelection} from './microCopySelection.mjs';
// Draft-only control. Edition and inventory remain authoritative outside this form.
export function planArenaRoomDraft({room,edition,micro,macro,microSelection}={}){
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
 if(!room||!edition||!micro||!macro||!positive(edition.id)||!positive(edition.edition_quantity)||room.album_edition!==edition.id||micro.album_edition!==edition.id||macro.albumEdition!==edition.id)throw Error('ARENA_ROOM_EDITION_MISMATCH');
 const n=edition.edition_quantity;
 if(![micro.available_copies,micro.reserved_copies,micro.issued_copies,micro.held_copies].every(nonnegative)||micro.edition_quantity!==n||micro.available_copies+micro.reserved_copies+micro.issued_copies+micro.held_copies!==n)throw Error('ARENA_ROOM_MICRO_UNRECONCILED');
 if(macro.verified!==true||macro.editionQuantity!==n||![macro.available,macro.globalAvailable].every(nonnegative)||macro.available>n)throw Error('ARENA_ROOM_MACRO_UNRECONCILED');
 if(typeof room.room_number!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(room.room_number)||!positive(room.offer_quantity)||!['giveaway','purchase_offer'].includes(room.distribution_type)||!Number.isFinite(Date.parse(room.drop_at))||room.state!=='draft')throw Error('ARENA_ROOM_DRAFT_INVALID');
 const qty=room.offer_quantity;
 if(qty>micro.available_copies||qty>macro.available||qty>macro.globalAvailable)throw Error('ARENA_ROOM_INSUFFICIENT_AVAILABLE_INVENTORY');
 const selectionPlan=microSelection===undefined?null:planMicroCopySelection({edition,inventory:micro,quantity:qty,rarityInventory:microSelection.rarityInventory,occupiedCopies:microSelection.occupiedCopies,selection:microSelection.selection});
 return Object.freeze({...(selectionPlan?{microSelection:selectionPlan}:{}),roomNumber:room.room_number,albumEdition:edition.id,editionQuantity:n,offerQuantity:qty,microRequested:qty,macroRequested:qty,microAvailableAfterReservation:micro.available_copies-qty,macroAvailableAfterReservation:macro.available-qty,state:'draft',reservationAuthorized:false,inventoryChanged:false});
}
