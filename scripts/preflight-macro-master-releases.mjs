import pg from 'pg';
import {validateEdition} from '../server/macroEditionOne.mjs';
import {readMasterCharacters} from '../server/masterCharactersRead.mjs';
import {readMasterReleases} from '../server/masterReleasesRead.mjs';
const e=validateEdition(), token=process.env.AJINE_DIRECTUS_TOKEN;
if(!token||!process.env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('DIRECTUS_AND_DATABASE_REQUIRED');
async function read(collection){
 const u=new URL('https://directus-on-nft.onrender.com/items/'+collection);
 u.searchParams.set('filter[edition_code][_eq]',e.editionCode);
 u.searchParams.set('limit','100');
 const res=await fetch(u,{redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token}});
 if(!res.ok)throw Error('DIRECTUS_READ_FAILED '+collection+' '+res.status);
 const {data}=await res.json();
 if(!Array.isArray(data))throw Error('INVALID_DIRECTUS_DATA');
 return data;
}
const [editions,budgets,charactersJson,releasesJson]=await Promise.all([read('AJINE_Macro_Editions'),read('AJINE_Macro_Rarity_Budgets'),readMasterCharacters(),readMasterReleases()]);
if(editions.length!==1||Number(editions[0].lifetime_max_supply)!==e.total||Number(editions[0].character_slots)!==e.characterCount||editions[0].distribution_enabled!==false||editions[0].status!=='draft')throw Error('DIRECTUS_EDITION_CONFLICT');
if(budgets.length!==e.tiers.length)throw Error('DIRECTUS_BUDGET_COUNT_CONFLICT');
for(const t of e.tiers){
 const matches=budgets.filter(b=>b.rarity_tier===t.rarity);
 if(matches.length!==1||Number(matches[0].lifetime_max_supply)!==t.capacity||Number(matches[0].character_slots)!==t.characters||matches[0].status!=='draft')throw Error('DIRECTUS_RARITY_CONFLICT '+t.rarity);
}
const db=new pg.Client({connectionString:process.env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:7000,statement_timeout:15000});
try{
 await db.connect();await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0].name!=='ajine_nft_postgres')throw Error('WRONG_DATABASE');
 const {rows}=await db.query('SELECT rarity_tier,capacity,provisioned,reserved,distributed FROM ajine_private.macro_inventory_status WHERE edition_code=$1',[e.editionCode]);
 const edition=(await db.query('SELECT lifetime_max_supply,distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code=$1',[e.editionCode])).rows[0];
 if(!edition||Number(edition.lifetime_max_supply)!==e.total||edition.distribution_enabled!==false||rows.length!==e.tiers.length)throw Error('POSTGRES_EDITION_CONFLICT');
 for(const t of e.tiers)if(!rows.some(r=>r.rarity_tier===t.rarity&&Number(r.capacity)===t.capacity))throw Error('POSTGRES_RARITY_CONFLICT '+t.rarity);
 const {characters}=JSON.parse(charactersJson),{releases}=JSON.parse(releasesJson);
 console.log(JSON.stringify({edition:e.editionCode,budgetsMatched:rows.length,total:e.total,characterSlots:e.characterCount,characters:characters.map(c=>({id:c.id,code:c.character_code,name:c.character_name,status:c.status})),releases:releases.map(r=>({id:r.id,code:r.release_code,character:r.character,rarity:r.rarity_tier,capacity:r.lifetime_max_supply,enabled:r.distribution_enabled})),inventory:rows,distributionActive:false,inventoryChanged:false}));
 await db.query('COMMIT');
}finally{await db.end();}
