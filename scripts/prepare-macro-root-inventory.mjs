import pg from 'pg';
import {readMasterCollections} from '../server/masterCollectionsRead.mjs';
import {readMasterCharacters} from '../server/masterCharactersRead.mjs';
import {readMasterReleases} from '../server/masterReleasesRead.mjs';
import {buildMacroBetaNumberedMapping} from '../server/macroBetaNumberedMapping.mjs';
const rootId='4bbbd3d5-1a0e-4f50-8b08-cae394dcb6cd';
const [c,h,r]=(await Promise.all([readMasterCollections(),readMasterCharacters(),readMasterReleases()])).map(JSON.parse);
const root=c.collections.find(x=>x.id===rootId);
if(!root||root.collection_code!=='STREET-PHARAOHS'||root.status!=='draft'||root.distribution_enabled!==false||r.releases.length||h.characters.some(x=>x.master_collection!==rootId||x.status!=='draft'))throw Error('ROOT_MASTER_STATE_MISMATCH');
const plan=buildMacroBetaNumberedMapping(h.characters);
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!url)throw Error('DATABASE_URL_REQUIRED');
const client=new pg.Client({connectionString:url});
await client.connect();
try{
 await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const {rows:[s]}=await client.query(`SELECT current_database()='ajine_nft_postgres' AS production,
 (SELECT count(*) FROM ajine_private.mystery_release_supply) AS releases,
 (SELECT count(*) FROM ajine_private.macro_root_release_identity) AS identities,
 (SELECT count(*) FROM ajine_private.macro_edition_roots WHERE edition_code='GLOBAL-MACRO-I' AND collection_id=$1 AND collection_code='STREET-PHARAOHS') AS roots,
 (SELECT count(*) FROM ajine_private.macro_edition_budget WHERE edition_code='GLOBAL-MACRO-I' AND lifetime_max_supply=40000000 AND NOT distribution_enabled) AS editions`,[rootId]);
 const {rows:budgets}=await client.query("SELECT rarity_tier,capacity,provisioned FROM ajine_private.macro_rarity_budget WHERE edition_code='GLOBAL-MACRO-I'");
 const totals=new Map();
 for(const slot of plan.slots)totals.set(slot.rarity,(totals.get(slot.rarity)||0)+slot.capacity);
 if(!s.production||s.releases!=='0'||s.identities!=='0'||s.roots!=='1'||s.editions!=='1'||budgets.length!==10||budgets.some(b=>Number(b.capacity)!==totals.get(b.rarity_tier)||b.provisioned!=='0')||plan.plannedSupply!==40000000)throw Error('ROOT_INVENTORY_PREFLIGHT_FAILED');
 await client.query('COMMIT');
 console.log(JSON.stringify({...plan,rootId,productionVerified:true,inventoryChanged:false}));
}finally{await client.end();}
