import {readMasterCollections} from './masterCollectionsRead.mjs';
import {readMasterCharacters} from './masterCharactersRead.mjs';
import {readMasterReleases} from './masterReleasesRead.mjs';
const tiers=['Ultimate','Mega Grail','Ultra Grail','Grail','Legendary','Ultra Rare','Medium Rare','Rare','Uncommon','Common'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const positive=v=>/^[1-9][0-9]*$/.test(String(v))&&Number.isSafeInteger(Number(v));
export function buildMacroCollectionBlueprint(request,collections,characters,releases){
 if(!request||request.edition_code!=='GLOBAL-MACRO-I'||request.allocation_status!=='draft'||String(request.confirmed_inventory_qty)!=='0'||request.macro_transfer_ref!=null||!tiers.slice(1).includes(request.rarity_tier)||!positive(request.requested_inventory_qty))throw Error('INVALID_DRAFT_REQUEST');
 for(const k of ['request_code','collection_code','source_collection_code'])if(typeof request[k]!=='string'||!request[k].trim()||request[k]!==request[k].trim())throw Error('INVALID_REQUEST_IDENTITY');
 const target=collections.filter(c=>c.collection_code===request.collection_code);
 const source=collections.filter(c=>c.collection_code===request.source_collection_code);
 if(target.length!==1||source.length!==1||target[0].id===source[0].id||target[0].status!=='draft'||target[0].distribution_enabled!==false)throw Error('INVALID_COLLECTIONS');
 const members=characters.filter(c=>c.master_collection===target[0].id);
 if(!members.length||members.some(c=>!positive(c.id)||typeof c.character_code!=='string'||!c.character_code.trim())||new Set(members.map(c=>c.id)).size!==members.length||new Set(members.map(c=>c.character_code)).size!==members.length)throw Error('INVALID_CHARACTERS');
 const byId=new Map(members.map(c=>[c.id,c]));
 const rows=releases.filter(r=>byId.has(r.character));
 if(!rows.length||rows.some(r=>!uuid.test(r.id)||!tiers.includes(r.rarity_tier)||!positive(r.lifetime_max_supply)||r.status!=='draft'||r.distribution_enabled!==false)||new Set(rows.map(r=>r.id.toLowerCase())).size!==rows.length)throw Error('INVALID_RELEASES');
 const batch=rows.map(r=>({release_id:r.id.toLowerCase(),character_code:byId.get(r.character).character_code,collection_rarity:r.rarity_tier,quantity:Number(r.lifetime_max_supply)})).sort((a,b)=>a.release_id.localeCompare(b.release_id));
 const quantity=batch.reduce((n,r)=>n+r.quantity,0);
 if(!Number.isSafeInteger(quantity)||quantity!==Number(request.requested_inventory_qty))throw Error('BATCH_QUANTITY_MISMATCH');
 return {schemaVersion:'macro.collection.blueprint.v1',requestCode:request.request_code,editionCode:request.edition_code,sourceCollectionCode:request.source_collection_code,collectionCode:request.collection_code,macroRarity:request.rarity_tier,quantity,releases:batch,authorized:false,inventoryChanged:false,distributionActive:false};
}
export async function readMacroCollectionBlueprint(request,options={}){
 const [c,h,r]=await Promise.all([readMasterCollections(options),readMasterCharacters(options),readMasterReleases(options)]).then(values=>values.map(JSON.parse));
 if(c.schemaVersion!=='mystery.collections.v1'||h.schemaVersion!=='mystery.characters.v1'||r.schemaVersion!=='mystery.releases.v1')throw Error('MASTER_SCHEMA_MISMATCH');
 return JSON.stringify(buildMacroCollectionBlueprint(request,c.collections,h.characters,r.releases));
}
