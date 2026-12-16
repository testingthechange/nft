import {spawnSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const ROOT='STREET-PHARAOHS';
const codes=(rows)=> {
 if(!Array.isArray(rows)||rows.some(r=>!r.collection_code)||new Set(rows.map(r=>r.collection_code)).size!==rows.length)throw Error('COLLECTION_SETUP_VIEW_PARTITION_INVALID');
 return rows.map(r=>r.collection_code).sort();
};
export function verifyCollectionSetup(master,dilution,apply){
 if(master?.apply!==apply||dilution?.apply!==apply||master.verified!==true||
 master.charactersChanged!==false||master.inventoryChanged!==false||master.relationshipsChanged!==false||
 dilution.inventoryChanged!==false||dilution.journalChanged!==false||dilution.serialsChanged!==false||dilution.permissionsChanged!==false||
 dilution.partitionedBy!=='destination_collection')throw Error('COLLECTION_SETUP_REPORT_INVALID');
 const parents=codes(master.views),releases=codes(master.releaseViews),destinations=codes(dilution.views);
 if(!parents.length||JSON.stringify(parents)!==JSON.stringify(releases)||JSON.stringify(parents.filter(c=>c!==ROOT))!==JSON.stringify(destinations))throw Error('COLLECTION_SETUP_VIEW_PARTITION_MISMATCH');
 const id=(rows,code)=>rows.find(r=>r.collection_code===code)?.bookmark_id??null;
 const collections=parents.map(collectionCode=>({collectionCode,characterRegistryBookmark:id(master.views,collectionCode),macroSerialLogBookmark:id(master.releaseViews,collectionCode),dilutionSerialLogBookmark:id(dilution.views,collectionCode)}));
 const validId=v=>Number.isSafeInteger(v)&&v>0;
 const allBookmarksPresent=collections.every(c=>validId(c.characterRegistryBookmark)&&validId(c.macroSerialLogBookmark)&&(c.collectionCode===ROOT||validId(c.dilutionSerialLogBookmark)));
 if(apply&&(!allBookmarksPresent||master.serialQuantitiesVisible!==true||master.readableLayouts!==true||master.collectionItemPages!==true))throw Error('COLLECTION_SETUP_READBACK_FAILED');
 return {apply,setupComplete:apply&&allBookmarksPresent,allBookmarksPresent,collections,inventoryChanged:false,journalChanged:false,serialsChanged:false,arenaTriggered:false};
}
export function setupMacroCollectionViews({args=[],env=process.env,spawn=spawnSync}={}){
 const apply=args.includes('--apply');
 if(args.some(a=>a!=='--apply')||(apply&&env.AJINE_CONFIRM_MACRO_COLLECTION_SETUP!=='YES'))throw Error('MACRO_COLLECTION_SETUP_CONFIRMATION_REQUIRED');
 const run=(file,confirmation)=>{
  const result=spawn(process.execPath,[fileURLToPath(new URL(file,import.meta.url)),...(apply?['--apply']:[])],{env:{...env,...(apply?{[confirmation]:'YES'}:{})},encoding:'utf8',stdio:['ignore','pipe','inherit']});
  if(result.error||result.status!==0)throw Error('COLLECTION_SETUP_CHILD_FAILED:'+file);
  return JSON.parse(result.stdout.trim());
 };
 const master=run('./install-master-character-views.mjs','AJINE_CONFIRM_MASTER_CHARACTER_VIEWS');
 const dilution=run('./install-dilution-serial-log-views.mjs','AJINE_CONFIRM_DILUTION_SERIAL_LOG_VIEWS');
 return verifyCollectionSetup(master,dilution,apply);
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)console.log(JSON.stringify(setupMacroCollectionViews({args:process.argv.slice(2)})));
