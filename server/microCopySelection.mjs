// Shared Micro selection policy. The caller must read the complete, locked inventory
// and approved rarity map from authoritative storage; this function never writes.
export function planMicroCopySelection({edition,inventory,rarityInventory,occupiedCopies,quantity,selection}={}){
 const positive=n=>Number.isSafeInteger(n)&&n>0;
 const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
 if(!edition||!positive(edition.id)||!positive(edition.first_copy_number)||!positive(edition.last_copy_number)||!positive(edition.edition_quantity)||edition.last_copy_number-edition.first_copy_number+1!==edition.edition_quantity||!positive(quantity))throw Error('MICRO_SELECTION_EDITION_INVALID');
 const first=edition.first_copy_number,last=edition.last_copy_number;
 const inside=n=>positive(n)&&n>=first&&n<=last;
 if(!inventory||inventory.album_edition!==edition.id||inventory.edition_quantity!==edition.edition_quantity||!['available_copies','issued_copies','reserved_copies','held_copies'].every(k=>nonnegative(inventory[k]))||inventory.available_copies+inventory.issued_copies+inventory.reserved_copies+inventory.held_copies!==edition.edition_quantity)throw Error('MICRO_SELECTION_INVENTORY_UNRECONCILED');
 if(rarityInventory?.verified!==true||rarityInventory.complete!==true||rarityInventory.albumEdition!==edition.id||!Array.isArray(rarityInventory.rareCopies))throw Error('MICRO_SELECTION_RARITY_MAP_REQUIRED');
 const rares=new Map();
 for(const r of rarityInventory.rareCopies){if(!inside(r?.copyNumber)||typeof r.rarity!=='string'||!r.rarity.trim()||['common','unrated'].includes(r.rarity.trim().toLowerCase())||rares.has(r.copyNumber))throw Error('MICRO_SELECTION_RARITY_MAP_INVALID');rares.set(r.copyNumber,r.rarity);}
 if(!Array.isArray(occupiedCopies))throw Error('MICRO_SELECTION_OCCUPIED_REQUIRED');
 const occupied=new Set(),counts={issued:0,reserved:0,held:0};
 for(const r of occupiedCopies){if(!inside(r?.copyNumber)||!Object.hasOwn(counts,r.state)||occupied.has(r.copyNumber))throw Error('MICRO_SELECTION_OCCUPIED_INVALID');occupied.add(r.copyNumber);counts[r.state]++;}
 if(Object.keys(counts).some(k=>counts[k]!==inventory[k+'_copies']))throw Error('MICRO_SELECTION_OCCUPIED_UNRECONCILED');
 if(quantity>inventory.available_copies)throw Error('MICRO_SELECTION_INSUFFICIENT');
 const picks=[];
 if(selection?.mode==='common_sequential'){
  // Do not use max issued number: a rare copy may have been issued well ahead
  // of the Common sequence, and released Common reservations may leave gaps.
  for(let n=first;n<=last&&picks.length<quantity;n++)if(!rares.has(n)&&!occupied.has(n))picks.push(n);
 }else if(selection?.mode==='all_sequential'){
  // Arena Standard uses the same available stock, including recognized numbers.
  for(let n=first;n<=last&&picks.length<quantity;n++)if(!occupied.has(n))picks.push(n);
 }else if(selection?.mode==='recognized_sequential'){
  for(let n=first;n<=last&&picks.length<quantity;n++)if(rares.has(n)&&!occupied.has(n))picks.push(n);
 }else if(selection?.mode==='rare_exact'){
  if(!Array.isArray(selection.copyNumbers)||selection.copyNumbers.length!==quantity||new Set(selection.copyNumbers).size!==quantity||selection.copyNumbers.some(n=>!rares.has(n)||occupied.has(n)))throw Error('MICRO_SELECTION_RARE_UNAVAILABLE');
  picks.push(...selection.copyNumbers);
 }else throw Error('MICRO_SELECTION_MODE_INVALID');
 if(picks.length!==quantity)throw Error('MICRO_SELECTION_ELIGIBLE_STOCK_INSUFFICIENT');
 return Object.freeze({albumEdition:edition.id,mode:selection.mode,copyNumbers:Object.freeze(picks),quantity,inventoryChanged:false,reservationAuthorized:false});
}
