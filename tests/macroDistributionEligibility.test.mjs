import test from 'node:test';
import assert from 'node:assert/strict';
import {isMacroDistributionEligible as eligible} from '../server/macroDistributionEligibility.mjs';
const fixture=()=>({now:Date.parse('2026-12-12T12:00:00Z'),edition:{edition_code:'GLOBAL-MACRO-I',distribution_enabled:true},collection:{id:1,collection_code:'LIVE',status:'active',distribution_enabled:true,activation_at:'2026-12-01T00:00:00Z'},character:{id:2,master_collection:1},release:{id:'r',character:2,status:'active',distribution_enabled:true,distribution_weight:1,activation_at:'2026-12-01T00:00:00Z',album_scope:'all',rarity_tier:'Common'},supply:{release_id:'r',edition_code:'GLOBAL-MACRO-I',rarity_tier:'Common',lifetime_max_supply:'100',reserved_count:'0',confirmed_count:'0'}});
test('eligible fixture',()=>assert.equal(eligible(fixture()),true));
for(const [group,key,value] of [['edition','distribution_enabled',false],['collection','distribution_enabled',false],['collection','collection_code','MACRO-TEST-COLLECTION'],['release','distribution_enabled',false],['release','distribution_weight',0],['release','activation_at','2027-01-01'],['release','deactivation_at','2026-12-12T12:00:00Z'],['release','album_scope','restricted'],['supply','reserved_count','100'],['supply','release_id','wrong'],['character','master_collection',9],['collection','status','draft']]){
 test(group+'.'+key+' rejects '+value,()=>{const f=fixture();f[group][key]=value;assert.equal(eligible(f),false);});
}
test('missing input fails closed',()=>assert.equal(eligible(),false));

test('unknown legacy global scope fails closed',()=>{const f=fixture();f.release.album_scope='global';assert.equal(eligible(f),false);});
