// Run locally only. Never run this on GitHub Actions or Render.
// Creates a new, non-custody Polygon signing key in an explicit, private file.
// Prints only the public address. Does not communicate with Polygon.
import {Wallet,getAddress} from 'ethers';
import {open,realpath,chmod} from 'node:fs/promises';
import {dirname,resolve,sep} from 'node:path';

const pathArg=process.argv[2];
if(!pathArg){console.error('Usage: node scripts/create-local-transfer-wallet.mjs /absolute/path/outside/repository/transfer-key.txt');process.exit(1);}
const output=resolve(pathArg);
const repo=await realpath(process.cwd());
const parent=await realpath(dirname(output));
if(!output.startsWith(sep)||parent===repo||parent.startsWith(repo+sep)){
 console.error('KEY_PATH_MUST_BE_OUTSIDE_REPOSITORY');process.exit(1);
}
process.umask(0o077);
const wallet=Wallet.createRandom();
let handle;
try{
 handle=await open(output,'wx',0o600); // Never overwrite an existing key.
 await handle.writeFile(wallet.privateKey+'\n',{encoding:'utf8'});
 await handle.sync();
 await handle.close();handle=null;
 await chmod(output,0o600);
 console.log('TRANSFER_WALLET_PUBLIC_ADDRESS='+getAddress(wallet.address));
 console.log('Private key saved only to the explicitly specified local file; never paste it into chat or source control.');
 console.log('Next: back up securely, then add as the protected GitHub environment secret AJINE_AMOY_TRANSFER_SIGNER_PRIVATE_KEY.');
}catch{
 console.error('KEY_FILE_CREATION_FAILED. Check location and permissions; an existing file will not be overwritten.');
 process.exitCode=1;
}finally{if(handle)await handle.close();}
