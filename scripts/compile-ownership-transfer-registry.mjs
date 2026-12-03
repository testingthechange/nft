import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import solc from 'solc';

const require=createRequire(import.meta.url);
const path='contracts/BetaOwnershipTransferRegistry.sol';
export function compileOwnershipTransferRegistry(){
 const input={language:'Solidity',sources:{[path]:{content:readFileSync(path,'utf8')}},
  settings:{optimizer:{enabled:true,runs:200},outputSelection:{'*':{'*':['abi','evm.bytecode.object']}}}};
 const output=JSON.parse(solc.compile(JSON.stringify(input),{import:name=>{
  try{
   if(!name.startsWith('@openzeppelin/contracts/'))return {error:'disallowed_import'};
   return {contents:readFileSync(require.resolve(name),'utf8')};
  }catch{return {error:'missing_import'};}
 }}));
 const errors=(output.errors||[]).filter(e=>e.severity==='error');
 if(errors.length)throw Error(errors.map(e=>e.formattedMessage).join('\n'));
 const artifact=output.contracts?.[path]?.BetaOwnershipTransferRegistry;
 if(!artifact?.abi||!artifact?.evm?.bytecode?.object)throw Error('TRANSFER_REGISTRY_ARTIFACT_MISSING');
 for(const fn of ['recordTransfer','recorded','latestCommitment','nft','custody','owner'])
  if(!artifact.abi.some(x=>x.type==='function'&&x.name===fn))throw Error('MISSING_ABI_'+fn);
 return {abi:artifact.abi,bytecode:artifact.evm.bytecode.object};
}
if(process.argv[1]&&resolve(process.argv[1])===resolve(fileURLToPath(import.meta.url))){
 const a=compileOwnershipTransferRegistry();
 console.log(JSON.stringify({ok:true,contract:'BetaOwnershipTransferRegistry',bytecode_bytes:a.bytecode.length/2,abi_entries:a.abi.length,deployed:false}));
}
