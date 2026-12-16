import test from 'node:test';
import assert from 'node:assert/strict';
import {characterView, characterPageLayout, collectionCharacterOptions, CHARACTER_FIELDS, MASTER_FIELDS} from '../server/masterCharacterPageLayout.mjs';

test('each known and future collection uses a different exact parent filter',()=>{
 const groups=[{collection_code:'STREET-PHARAOHS',collection_name:'Street Pharaohs'},{collection_code:'SANDBOX-PHARAOHS',collection_name:'Sandbox Pharaohs'},{collection_code:'FUTURE',collection_name:'Future'}];
 const views=groups.map(characterView);
 assert.equal(new Set(views.map(v=>v.bookmark)).size,3);
 assert.deepEqual(views.map(v=>v.filter.master_collection.collection_code._eq),groups.map(g=>g.collection_code));
 assert.match(views[0].bookmark,/Collection 1/);
 assert.match(views[1].bookmark,/Collection 2/);
});
test('readable tabular pages keep other layout settings and use artwork columns',()=>{
 const prior={layout_query:{cards:{limit:20},tabular:{extra:true}},layout_options:{cards:{size:3},tabular:{align:{status:'left'},widths:{character_name:144,other:60}}}};
 const page=characterPageLayout(prior);
 assert.deepEqual(page.layout_query.tabular.fields,CHARACTER_FIELDS);
 assert.equal(page.layout_options.tabular.widths.character_name,290);
 assert.equal(page.layout_options.tabular.widths.other,60);
 assert.equal(page.layout_options.tabular.spacing,'comfortable');
 assert.equal(page.layout_options.tabular.align.status,'left');
 assert.equal(page.layout_query.tabular.extra,true);
 assert.deepEqual(page.layout_query.cards,prior.layout_query.cards);
 assert.deepEqual(page.layout_options.cards,prior.layout_options.cards);
 assert.deepEqual(characterPageLayout(page),page);
 assert.deepEqual(characterPageLayout(prior,true).layout_query.tabular.fields,MASTER_FIELDS);
 assert.equal(prior.layout_options.tabular.widths.character_name,144);
});
test('collection item page displays editable existing character links without enabling reattachment',()=>{
 const options=collectionCharacterOptions({enableCreate:true,enableSelect:true,other:'preserved'});
 assert.deepEqual(options.fields,CHARACTER_FIELDS);
 assert.equal(options.layout,'table');
 assert.equal(options.enableLink,true);
 assert.equal(options.enableSearchFilter,true);
 assert.equal(options.enableCreate,false);
 assert.equal(options.enableSelect,false);
 assert.equal(options.limit,100);
 assert.equal(options.other,'preserved');
 assert.deepEqual(collectionCharacterOptions(options),options);
});
