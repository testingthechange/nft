import pg from 'pg';
import {standardRegistrationEligibility,arenaStandardRegistrationEligibility} from '../server/standardReleaseAdmission.mjs';

// Repeat the production-engine admission regression without any table writes,
// real checkout, allocation, journal post, or mint.
const cases=[
 ['before_drop','arena',0,51,50,50,true,true,true,true,1,20000,20000,false,true],
 ['inside_room','arena',0,50,50,50,true,true,true,true,1,20000,20000,false,false],
 ['presale_slot','arena',1,51,50,50,true,true,true,true,1,20000,20000,false,false],
 ['edition_exhausted','arena',0,20001,50,50,true,true,true,true,1,20000,20000,false,false],
 ['open_room','arena',0,51,50,50,false,true,true,true,1,20000,20000,false,false],
 ['before_close','arena',0,51,50,50,true,false,true,true,1,20000,20000,false,false],
 ['partial_room','arena',0,51,49,50,true,true,true,true,1,20000,20000,false,false],
 ['wrong_manifest','arena',0,51,50,50,true,true,false,true,1,20000,20000,false,false],
 ['wrong_edition','arena',0,51,50,50,true,true,true,false,1,20000,20000,false,false],
 ['shifted_first_public','arena',0,151,50,50,true,true,true,true,101,200,100,false,true],
 ['shifted_last_reserved','arena',0,150,50,50,true,true,true,true,101,200,100,false,false],
 ['malformed_snapshot','arena',0,51,50,50,true,true,true,true,1,20000,20000,true,false],
 ['invalid_quantity','arena',0,51,50,50,true,true,true,true,1,20000,20001,false,false],
 ['ordinary_standard','standard',0,5,0,0,false,false,false,false,1,20000,20000,false,true],
 ['ordinary_wrong_slot','standard',1,5,0,0,false,false,false,false,1,20000,20000,false,false]
];
const placeholders=cases.map((row,i)=>'('+row.map((_,j)=>'$'+(i*row.length+j+1)+'::'+['text','text','integer','bigint','integer','integer','boolean','boolean','boolean','boolean','bigint','bigint','bigint','boolean','boolean'][j]).join(',')+')').join(',\n');
const adapt=p=>p.replaceAll('public.ajine_album_arena_ledger','ledger').replaceAll('public.player_manifests','manifests');
const sql=`WITH cases(name,mode,slot,copy_number,capacity,ceiling,closed,after_close,same_manifest,same_snapshot,first_copy,last_copy,quantity,malformed,expected) AS (VALUES ${placeholders}),
 base AS (SELECT *, 'share_'||name AS share_id, jsonb_build_object('firstCopy',first_copy,'lastCopy',last_copy,'quantity',quantity,'editionId',1,'editionNumber',1,'backsideColor','#FFC23B') AS edition FROM cases),
 registrations AS (SELECT name,share_id,slot AS arena_slot_number,copy_number,CASE WHEN after_close THEN '2026-12-16T16:00:00-08:00'::timestamptz ELSE '2026-12-16T15:30:00-08:00'::timestamptz END AS registered_at,CASE WHEN same_snapshot THEN CASE WHEN malformed THEN jsonb_set(edition,'{firstCopy}','"invalid"'::jsonb) ELSE edition END ELSE jsonb_set(edition,'{editionId}','2'::jsonb) END AS micro_edition_snapshot,expected FROM base),
 manifests AS (SELECT 1 AS id,share_id,mode AS release_type,'pub_'||name AS "publishId" FROM base),
 ledger AS (SELECT 'ALBUM-BETA-'||share_id AS album_id,CASE WHEN same_manifest THEN 'pub_'||name ELSE 'mismatch' END AS manifest_id,capacity,ceiling,closed,'2026-12-16T15:48:00-08:00'::timestamptz AS closed_at,CASE WHEN malformed THEN jsonb_set(edition,'{firstCopy}','"invalid"'::jsonb) ELSE edition END AS micro_edition_snapshot FROM base WHERE mode='arena'),
 checked AS (SELECT name,expected, ((${adapt(standardRegistrationEligibility)}) OR (${adapt(arenaStandardRegistrationEligibility)})) AS actual FROM registrations r)
 SELECT name,expected,actual,(actual IS NOT DISTINCT FROM expected) AS passed FROM checked ORDER BY name`;
if(!process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL)throw Error('COMMERCIAL_READONLY_DATABASE_REQUIRED');
const db=new pg.Client({connectionString:process.env.AJINE_COMMERCIAL_READONLY_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:10000});
await db.connect();
try{
 await db.query('BEGIN READ ONLY');
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='directus_h9v5')throw Error('COMMERCIAL_DB_MISMATCH');
 const {rows}=await db.query(sql,cases.flat());
 if(rows.length!==cases.length||rows.some(r=>r.passed!==true))throw Error('STANDARD_ADMISSION_SQL_REGRESSION '+JSON.stringify(rows.filter(r=>r.passed!==true)));
 console.log(JSON.stringify({verified:true,sqlCases:rows.length,inventoryChanged:false,journalChanged:false,registrationsCreated:false,minted:false}));
}finally{await db.query('ROLLBACK').catch(()=>{});await db.end();}
