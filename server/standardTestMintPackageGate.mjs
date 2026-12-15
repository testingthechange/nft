import {gatherTestStandardPackage} from './gatherTestStandardPackage.mjs';
import {prepareStandardMint} from './albumStandardMintPreflight.mjs';

// Readiness only: no chain writes or production mint authorization.
export async function checkStandardTestMintPackage(db,{env=process.env,gather=gatherTestStandardPackage,preflight=prepareStandardMint}={}){
 const id='35',albumId='ALBUM-BETA-share_568240',copyNumber='COPY-BETA-2';
 if(env.AJINE_STANDARD_GATHERING_PING!=='true'||env.AJINE_STANDARD_GATHERING_PING_REGISTRATION_ID!==id||env.AJINE_STANDARD_REAL_COMMON_TEST!=='true'||['AJINE_AMOY_MINT_ENABLED','AJINE_BETA_MINT_ENDPOINT_ENABLED','AJINE_ALBUM_STANDARD_MINT_ENABLED','AJINE_ALBUM_ARENA_MINT_ENABLED'].some(k=>env[k]!=='false'))throw Error('TEST_MINT_GATE_DISABLED');
 const receipts=(await db.query('SELECT assignment_ref,copy_number FROM ajine_private.standard_gathering_ping_receipts WHERE registration_id=$1',[id])).rows;
 const snapshots=(await db.query('SELECT assignment_ref FROM ajine_private.test_mystery_artwork_snapshots WHERE registration_id=$1',[id])).rows;
 if(receipts.length!==1||snapshots.length!==1||receipts[0].copy_number!==copyNumber||receipts[0].assignment_ref!==snapshots[0].assignment_ref||!snapshots[0].assignment_ref.startsWith('TEST-ONLY-'))throw Error('TEST_MINT_RECEIPT_REQUIRED');
 const p=await gather(id,{env});
 if(p.registrationId!==id||p.albumId!==albumId||p.copyNumber!==copyNumber||p.serial!==snapshots[0].assignment_ref||p.fullNftPackageVerified!==true||p.delivered!==true||p.testOnly!==true||p.inventoryChanged!==false||p.mintAuthorized!==false||p.nftPushed!==false)throw Error('TEST_MINT_PACKAGE_MISMATCH');
 const chain=await preflight({registrationId:id,env});
 if(chain.registrationId!==id||chain.albumId!==albumId||chain.copyNumber!==copyNumber||chain.existingTokenId!=='0'||chain.status!=='preflight_ready')throw Error('TEST_MINT_CHAIN_NOT_READY');
 return {registrationId:id,albumId,copyNumber,serial:p.serial,artwork:p.artwork,packageVerified:true,chainPreflightReady:true,mintAuthorized:false,inventoryChanged:false};
}
