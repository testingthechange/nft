// Connect Block 1 to Collection 1 only. No inventory or distribution writes.
// Dry-run by default. Live Directus changes require --apply and explicit confirmation.
const base='https://directus-on-nft.onrender.com';
const token=process.env.AJINE_DIRECTUS_TOKEN;
const apply=process.argv.includes('--apply');
const collection='AJINE_Macro_Editions';
const master='AJINE_Master_Collections';
const editionCode='BLOCK-1';
const sourceCode='STREET-PHARAOHS';
if(!token)throw Error('AJINE_DIRECTUS_TOKEN_REQUIRED');
if(apply&&process.env.AJINE_CONFIRM_BLOCK1_COLLECTION_LINK!=='YES')throw Error('AJINE_CONFIRM_BLOCK1_COLLECTION_LINK=YES_REQUIRED');
async function req(path,method='GET',body){
 const response=await fetch(base+path,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});
 if(!response.ok)throw Error(method+' '+path+' '+response.status+' '+(await response.text()).slice(0,1200));
 return response.status===204?null:(await response.json()).data;
}
const [collections,editionFields,masterFields]=await Promise.all([req('/collections'),req('/fields/'+collection),req('/fields/'+master)]);
if(!collections.some(x=>x.collection===collection)||!collections.some(x=>x.collection===master))throw Error('REQUIRED_COLLECTION_MISSING');
if(!masterFields.some(x=>x.field==='collection_code'))throw Error('MASTER_COLLECTION_CODE_FIELD_MISSING');
const sourceRows=await req('/items/'+master+'?filter[collection_code][_eq]='+encodeURIComponent(sourceCode)+'&limit=2');
if(sourceRows.length!==1)throw Error('COLLECTION1_SOURCE_NOT_UNIQUE');
const source=sourceRows[0];
const existingEditionField=editionFields.find(x=>x.field==='source_collection');
if(existingEditionField&&existingEditionField.type!=='uuid')throw Error('SOURCE_COLLECTION_FIELD_TYPE_CONFLICT');
const relations=await req('/relations');
const relation=relations.find(x=>(x.collection===collection&&x.field==='source_collection')||(x.many_collection===collection&&x.many_field==='source_collection'));
if(relation&&(relation.related_collection??relation.one_collection)!==master)throw Error('SOURCE_COLLECTION_RELATION_CONFLICT');
const editions=await req('/items/'+collection+'?filter[edition_code][_eq]='+encodeURIComponent(editionCode)+'&limit=2');
if(editions.length>1)throw Error('BLOCK1_EDITION_NOT_UNIQUE');
console.log(JSON.stringify({mode:apply?'apply':'dry_run',editionCollection:collection,editionCode,sourceCollection:sourceCode,sourceCollectionId:source.id,sourceFieldExists:!!existingEditionField,relationExists:!!relation,block1RecordExists:editions.length===1,inventoryChanged:false,serialsCreated:0,distributionEnabled:false},null,2));
if(apply){
 if(!existingEditionField)await req('/fields/'+collection,'POST',{field:'source_collection',type:'uuid',schema:{is_nullable:true}});
 if(!relation)await req('/relations','POST',{collection,field:'source_collection',related_collection:master});
 if(editions.length===0)await req('/items/'+collection,'POST',{edition_code:editionCode,edition_name:'Block 1',lifetime_max_supply:40000000,character_slots:13,distribution_enabled:false,status:'draft',source_collection:source.id});
 const [checkFields,checkRelations,checkEdition]=await Promise.all([req('/fields/'+collection),req('/relations'),req('/items/'+collection+'?filter[edition_code][_eq]='+encodeURIComponent(editionCode)+'&limit=2')]);
 const checkRelation=checkRelations.find(x=>(x.collection===collection&&x.field==='source_collection')||(x.many_collection===collection&&x.many_field==='source_collection'));
 if(!checkFields.some(x=>x.field==='source_collection'&&x.type==='uuid')||!checkRelation||(checkRelation.related_collection??checkRelation.one_collection)!==master||checkEdition.length!==1||checkEdition[0].source_collection!==source.id||Number(checkEdition[0].lifetime_max_supply)!==40000000||checkEdition[0].distribution_enabled!==false)throw Error('BLOCK1_COLLECTION_LINK_READBACK_FAILED');
 console.log('PASS Block 1 linked to Collection 1; no inventory, serials, or distribution changed.');
}else console.log('DRY RUN ONLY. No Directus changes made.');
