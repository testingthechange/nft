import pg from 'pg';
import {execFileSync} from 'node:child_process';
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_MACRO_ROOT_PROVISION!=='YES')throw Error('CONFIRMATION_REQUIRED');
const preview=JSON.parse(execFileSync(process.execPath,['scripts/register-macro-root-releases.mjs'],{encoding:'utf8'}));
const slots=preview.slots;
if(!preview.ultimateRegistered||preview.registeredReleases!==13||preview.plannedSupply!==40000000||preview.distributionActive!==false||slots.length!==13||new Set(slots.map(s=>s.id)).size!==13||slots.some(s=>!s.id||!s.character||s.status!=='draft'||s.distribution_enabled!==false))throw Error('MASTER_RELEASES_NOT_READY');
const rootId='4bbbd3d5-1a0e-4f50-8b08-cae394dcb6cd';
const edition='GLOBAL-MACRO-I';
const url=process.env.AJINE_CAMPAIGN_DATABASE_URL;
if(!url)throw Error('DATABASE_URL_REQUIRED');
const client=new pg.Client({connectionString:url});
await client.connect();
try{
 await client.query('BEGIN');
 await client.query("SET LOCAL lock_timeout='10s'");
 const {rows:[identity]}=await client.query("SELECT current_database()='ajine_nft_postgres' AND current_user='ajine_nft_postgres_user' AS ok");
 if(!identity.ok)throw Error('PRODUCTION_IDENTITY_MISMATCH');
 await client.query('LOCK TABLE ajine_private.mystery_release_supply,ajine_private.macro_edition_budget,ajine_private.macro_rarity_budget,ajine_private.macro_root_releases,ajine_private.macro_root_release_identity,ajine_private.macro_dilution_transfers IN ACCESS EXCLUSIVE MODE');
 const {rows:[state]}=await client.query(`SELECT
 (SELECT count(*) FROM ajine_private.mystery_release_supply) AS releases,
 (SELECT count(*) FROM ajine_private.macro_root_releases) AS roots,
 (SELECT count(*) FROM ajine_private.macro_root_release_identity) AS identities,
 (SELECT count(*) FROM ajine_private.macro_dilution_transfers) AS transfers,
 (SELECT count(*) FROM ajine_private.macro_edition_roots WHERE edition_code=$1 AND collection_id=$2 AND collection_code='STREET-PHARAOHS') AS binding,
 (SELECT count(*) FROM ajine_private.macro_edition_budget WHERE edition_code=$1 AND lifetime_max_supply=40000000 AND NOT distribution_enabled) AS editions`,[edition,rootId]);
 const {rows:budgets}=await client.query('SELECT rarity_tier,capacity,provisioned FROM ajine_private.macro_rarity_budget WHERE edition_code=$1',[edition]);
 const totals=new Map();
 for(const s of slots)totals.set(s.rarity_tier,(totals.get(s.rarity_tier)||0)+s.lifetime_max_supply);
 if(state.releases!=='0'||state.roots!=='0'||state.identities!=='0'||state.transfers!=='0'||state.binding!=='1'||state.editions!=='1'||budgets.length!==10||budgets.some(b=>b.provisioned!=='0'||Number(b.capacity)!==totals.get(b.rarity_tier)))throw Error('ROOT_PROVISION_PREFLIGHT_FAILED');
 for(const s of slots){
 const code='AJINE-'+String(s.release_code.endsWith('-01')?13:Number(s.release_code.slice(-2))-1).padStart(2,'0');
 await client.query('INSERT INTO ajine_private.mystery_release_supply(release_id,edition_code,rarity_tier,lifetime_max_supply) VALUES($1,$2,$3,$4)',[s.id,edition,s.rarity_tier,s.lifetime_max_supply]);
 await client.query('INSERT INTO ajine_private.macro_root_releases(release_id) VALUES($1)',[s.id]);
 await client.query('INSERT INTO ajine_private.macro_root_release_identity(release_id,edition_code,collection_id,character_code) VALUES($1,$2,$3,$4)',[s.id,edition,rootId,code]);
 }
 const {rows:[after]}=await client.query(`SELECT count(*) AS releases,sum(s.lifetime_max_supply) AS total,sum(s.reserved_count) AS reserved,sum(s.confirmed_count) AS distributed,
 (SELECT count(*) FROM ajine_private.macro_rarity_budget WHERE edition_code=$1 AND provisioned=capacity) AS full_tiers,
 (SELECT distribution_enabled FROM ajine_private.macro_edition_budget WHERE edition_code=$1) AS active
 FROM ajine_private.mystery_release_supply s JOIN ajine_private.macro_root_release_identity i ON i.release_id=s.release_id JOIN ajine_private.macro_root_releases r ON r.release_id=s.release_id WHERE s.edition_code=$1 AND i.collection_id=$2`,[edition,rootId]);
 if(after.releases!=='13'||after.total!=='40000000'||after.reserved!=='0'||after.distributed!=='0'||after.full_tiers!=='10'||after.active!==false)throw Error('ROOT_PROVISION_READBACK_FAILED');
 await client.query(apply?'COMMIT':'ROLLBACK');
 console.log(JSON.stringify({validated:true,provisioned:apply,verifiedUnits:40000000,releases:13,rarityTiers:10,reserved:0,distributed:0,inventoryChanged:apply,distributionActive:false}));
}catch(e){await client.query('ROLLBACK');throw e;}finally{await client.end();}
