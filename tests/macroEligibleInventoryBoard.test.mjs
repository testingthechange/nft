import test from 'node:test';
import assert from 'node:assert/strict';
import {gatherMacroEligibleInventory as gather} from '../server/macroEligibleInventoryBoard.mjs';
const fixture=()=>({now:Date.parse('2026-12-12T12:00:00Z'),edition:{edition_code:'GLOBAL-MACRO-I',distribution_enabled:true},collections:[{id:'c',collection_code:'LIVE',status:'active',distribution_enabled:true,activation_at:'2026-12-01T00:00:00Z'}],characters:[{id:2,master_collection:'c'}],releases:[{id:'r',character:2,status:'active',distribution_enabled:true,distribution_weight:3,activation_at:'2026-12-01T00:00:00Z',album_scope:'all',rarity_tier:'Common'}],supplies:[{release_id:'r',edition_code:'GLOBAL-MACRO-I',rarity_tier:'Common',lifetime_max_supply:'100',reserved_count:'2',confirmed_count:'3'}]});
test('G2 returns eligible inventory without mutation',()=>{const f=fixture(),before=JSON.stringify(f),out=gather(f);assert.deepEqual(out.candidates,[{releaseId:'r',rarityTier:'Common',weight:3,available:95}]);assert.equal(out.inventoryChanged,false);assert.equal(out.reservationAuthorized,false);assert.equal(JSON.stringify(f),before);});
for(const [name,change] of [
 ['disabled edition',f=>f.edition.distribution_enabled=false],
 ['disabled collection',f=>f.collections[0].distribution_enabled=false],
 ['isolated test collection',f=>f.collections[0].collection_code='MACRO-TEST-COLLECTION'],
 ['disabled release',f=>f.releases[0].distribution_enabled=false],
 ['exhausted supply',f=>f.supplies[0].confirmed_count='98'],
 ['missing character',f=>f.characters=[]],
 ['missing release',f=>f.releases=[]],
 ['zero weight',f=>f.releases[0].distribution_weight=0],
 ['restricted scope',f=>f.releases[0].album_scope='restricted']
])test('G2 excludes '+name,()=>{const f=fixture();change(f);assert.deepEqual(gather(f).candidates,[]);});
test('G2 rejects duplicate supply',()=>{const f=fixture();f.supplies.push({...f.supplies[0]});assert.throws(()=>gather(f),/DUPLICATE_OR_MISSING_ID/);});
test('G2 rejects invalid edition',()=>{const f=fixture();f.edition.edition_code='wrong';assert.throws(()=>gather(f),/INVALID_EDITION_SNAPSHOT/);});
