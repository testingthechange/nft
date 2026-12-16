// Collection 3 is a draft blueprint, not Macro stock or a dilution submission.
export const SLAB_COLLECTION = Object.freeze({
 code:'SLAB',name:'Slab',requestCode:'SLAB-DILUTION-001',source:'STREET-PHARAOHS',edition:'GLOBAL-MACRO-I',quantity:500,
 characters:Object.freeze([
  Object.freeze({code:'SLAB-01',name:'Slab Sovereign',rarity:'Legendary',quantity:5}),
  Object.freeze({code:'SLAB-02',name:'Slab Warden',rarity:'Rare',quantity:95}),
  Object.freeze({code:'SLAB-03',name:'Slab Scout',rarity:'Uncommon',quantity:400}),
 ]),
});
export function slabCollectionBlueprint(){
 const plan=SLAB_COLLECTION;
 if(plan.characters.length!==3||new Set(plan.characters.map(x=>x.code)).size!==3||
  new Set(plan.characters.map(x=>x.rarity)).size!==3||
  plan.characters.some(x=>!Number.isSafeInteger(x.quantity)||x.quantity<1)||
  plan.characters.reduce((n,x)=>n+x.quantity,0)!==plan.quantity)throw Error('SLAB_BLUEPRINT_INVALID');
 return plan.characters.map(x=>({...x,releaseCode:x.code+'-R1'}));
}
export function assertSlabDraft({collection,characters,releases,request}={}){
 const p=SLAB_COLLECTION,blueprint=slabCollectionBlueprint();
 if(!collection||collection.collection_code!==p.code||collection.collection_name!==p.name||collection.status!=='draft'||collection.distribution_enabled!==false||collection.activation_at!==null)throw Error('SLAB_COLLECTION_DRAFT_CONFLICT');
 if(!Array.isArray(characters)||characters.length!==3||!Array.isArray(releases)||releases.length!==3)throw Error('SLAB_DRAFT_ROW_COUNT_MISMATCH');
 for(const x of blueprint){
  const c=characters.find(y=>y.character_code===x.code),r=releases.find(y=>y.release_code===x.releaseCode);
  if(!c||c.character_name!==x.name||c.rarity_tier!==x.rarity||Number(c.edition_limit)!==x.quantity||c.status!=='draft'||c.master_collection!==collection.id)throw Error('SLAB_CHARACTER_CONFLICT:'+x.code);
  if(!r||r.release_name!==x.name||r.character!==c.id||r.rarity_tier!==x.rarity||Number(r.lifetime_max_supply)!==x.quantity||
   r.status!=='draft'||r.distribution_enabled!==false||r.release_type!=='original'||Number(r.distribution_weight)!==0||r.activation_at!==null)throw Error('SLAB_RELEASE_CONFLICT:'+x.releaseCode);
 }
 if(!request||request.request_code!==p.requestCode||request.collection_code!==p.code||request.master_collection!==collection.id||
  request.source_collection_code!==p.source||request.edition_code!==p.edition||request.rarity_tier!=='Common'||
  Number(request.requested_inventory_qty)!==p.quantity||Number(request.confirmed_inventory_qty)!==0||request.allocation_status!=='draft'||
  request.scheduler_enabled!==false||request.executed_at!==null||request.scheduled_injection_at!==null||request.macro_transfer_ref!==null)
  throw Error('SLAB_DILUTION_REQUEST_CONFLICT');
 return true;
}
