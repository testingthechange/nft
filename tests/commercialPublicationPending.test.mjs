// Run only against the isolated local ajine_pr317_test PostgreSQL database.
// Invoke with AJINE_COMMERCIAL_DATABASE_URL=postgresql://.../ajine_pr317_test
// and PGSSLMODE=disable node --test tests/commercialPublicationPending.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
const url=process.env.AJINE_COMMERCIAL_DATABASE_URL;
const eligible=(()=>{
 try { const u=new URL(url);return u.pathname==='/ajine_pr317_test'&&['localhost','127.0.0.1','::1'].includes(u.hostname); } catch{return false;}
})();
test('Commercial Pending migration local regression', {skip:!eligible&&'Requires isolated local ajine_pr317_test connection'}, async()=>{
 const db=new pg.Client({connectionString:url});
 await db.connect();
 try {
  await db.query('BEGIN');
  const manifest='share_903201';
  await db.query('DELETE FROM public.orders WHERE share_id=$1',[manifest]);
  await db.query('DELETE FROM public.ajine_album_arena_orders WHERE album_id=$1',['ALBUM-BETA-'+manifest]);
  await db.query('DELETE FROM public.ajine_album_arena_checkout_attempts WHERE album_id=$1',['ALBUM-BETA-'+manifest]);
  await db.query('DELETE FROM public.player_manifests WHERE share_id=$1',[manifest]);
  await db.query(`INSERT INTO public.player_manifests(share_id,"publishId",release_type,status_) VALUES($1,'pub_first','arena','holding')`,[manifest]);
  const one=await db.query('SELECT release_type FROM public.player_manifests WHERE share_id=$1',[manifest]);
  assert.equal(one.rows[0].release_type,'pending');
  await db.query(`UPDATE public.player_manifests SET release_type='standard', status_='live' WHERE share_id=$1`,[manifest]);
  await db.query(`UPDATE public.player_manifests SET "publishId"='pub_first' WHERE share_id=$1`,[manifest]);
  const same=await db.query('SELECT release_type FROM public.player_manifests WHERE share_id=$1',[manifest]);
  assert.equal(same.rows[0].release_type,'standard');
  await db.query(`UPDATE public.player_manifests SET "publishId"='pub_second', status_='holding' WHERE share_id=$1`,[manifest]);
  const changed=await db.query('SELECT release_type,status_ FROM public.player_manifests WHERE share_id=$1',[manifest]);
  assert.equal(changed.rows[0].release_type,'pending');
  assert.equal(changed.rows[0].status_,'holding');
  await db.query(`UPDATE public.player_manifests SET status_='live',release_type='standard' WHERE share_id=$1`,[manifest]);
  await db.query('SAVEPOINT reject_live_replacement');
  await assert.rejects(db.query(`UPDATE public.player_manifests SET "publishId"='pub_bad' WHERE share_id=$1`,[manifest]),/PUBLICATION_REPLACEMENT_REQUIRES_REVIEW/);
  await db.query('ROLLBACK TO SAVEPOINT reject_live_replacement');
  await db.query('INSERT INTO public.orders(share_id) VALUES($1)',[manifest]);
  await assert.rejects(db.query(`UPDATE public.player_manifests SET "publishId"='pub_third',status_='holding' WHERE share_id=$1`,[manifest]),/PUBLICATION_PURCHASE_HISTORY_EXISTS/);
  await db.query('ROLLBACK'); // clear aborted transaction and test fixtures
 } finally {await db.end();}
});
