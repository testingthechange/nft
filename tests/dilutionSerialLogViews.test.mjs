import test from 'node:test';
import assert from 'node:assert/strict';
import {dilutionSerialViews,dilutionSerialPageLayout} from '../server/dilutionSerialLogViews.mjs';
const groups=[{collection_code:'STREET-PHARAOHS',collection_name:'Street Pharaohs',conversion_count:0},{collection_code:'SANDBOX-PHARAOHS',collection_name:'Sandbox Pharaohs',conversion_count:0},{collection_code:'SLAB',collection_name:'Slab',conversion_count:500}];
test('views partition by destination without counting root source twice or inventing legacy serials',()=>{
 const v=dilutionSerialViews(groups,500);
 assert.deepEqual(v.map(x=>[x.bookmark,x.conversion_count,x.filter]),[['Collection 2 — Sandbox Pharaohs',0,{destination_collection:{_eq:'SANDBOX-PHARAOHS'}}],['Collection 3 — Slab',500,{destination_collection:{_eq:'SLAB'}}]]);
 assert.equal(dilutionSerialViews([...groups,{collection_code:'NEXT',collection_name:'Next',conversion_count:12}],512).length,3);
 assert.throws(()=>dilutionSerialViews(groups,501),/PARTITION_INCOMPLETE/);
 assert.throws(()=>dilutionSerialViews([...groups,groups[2]],1000),/PARTITION_INCOMPLETE/);
 assert.throws(()=>dilutionSerialViews([{...groups[0],conversion_count:1},...groups.slice(1)],501),/PARTITION_INCOMPLETE/);
});
test('readable serial log preserves unrelated layout and shows both original and replacement serials',()=>{
 const prior={layout_query:{cards:{limit:20},tabular:{other:true}},layout_options:{tabular:{widths:{other:80}}}};
 const page=dilutionSerialPageLayout(prior,true);
 assert.deepEqual(page.layout_query.tabular.fields.slice(0,3),['destination_collection','source_serial','destination_serial']);
 assert.equal(page.layout_query.tabular.limit,100);
 assert.equal(page.layout_options.tabular.widths.other,80);
 assert.equal(page.layout_query.tabular.other,true);
 assert.deepEqual(page.layout_query.cards,prior.layout_query.cards);
 assert.deepEqual(dilutionSerialPageLayout(page,true),page);
 assert.deepEqual(dilutionSerialPageLayout().layout_query.tabular.sort,['destination_serial']);
});
