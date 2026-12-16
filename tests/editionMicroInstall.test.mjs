import test from 'node:test';
import assert from 'node:assert/strict';
import {installEditionMicro} from '../scripts/install-edition-micro.mjs';
const setup=(row={id:1})=>{
  let rows=row?[row]:[],fields=[{field:'id',type:'integer'}],relations=[],writes=[];
  const api=async(path,method='GET',body)=>{
    if(method!=='GET')writes.push({path,method});
    if(path.startsWith('/items/AJINE_Album_Campaigns?'))return [{id:1,album_id:'ALBUM-BETA-share_475784',album_title:'Beta Max'}];
    if(path==='/fields/Edition_Micro'){if(method==='POST')fields.push(body);return fields;}
    if(path==='/relations'){if(method==='POST')relations.push(body);return relations;}
    if(path==='/items/Edition_Micro?limit=2')return rows.map(r=>({...r}));
    if(path==='/items/Edition_Micro/1'&&method==='PATCH'){rows[0]={...rows[0],...body};return rows[0];}
    if(path==='/items/Edition_Micro'&&method==='POST'){rows=[{id:1,...body}];return rows[0];}
    throw Error('UNEXPECTED_ROUTE:'+path);
  };
  return {api,writes};
};
test('dry run identifies six fields and does not write',async()=>{
 const {api,writes}=setup();const r=await installEditionMicro(api);
 assert.equal(r.missing.length,6);assert.equal(r.action,'fill');assert.equal(writes.length,0);
});
test('apply fills existing blank row and readback is idempotent',async()=>{
 const {api,writes}=setup();const r=await installEditionMicro(api,{apply:true});
 assert.equal(r.verified,true);assert.equal(r.edition_quantity,20000);assert.equal(r.inventoryChanged,false);
 assert.equal(writes.length,8);
 await installEditionMicro(api,{apply:true});assert.equal(writes.length,8);
});
test('existing nonblank data blocks all writes',async()=>{
 const {api,writes}=setup({id:1,edition_quantity:500});
 await assert.rejects(installEditionMicro(api,{apply:true}),/EXISTING_EDITION_DATA/);
 assert.equal(writes.length,0);
});
