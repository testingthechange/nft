import {strict as assert} from 'node:assert';
import {nftVerifiedMarketplaceIdentity,submitNftMarketplaceBid} from '../server/marketplaceNftCustomerAdmission.mjs';
const session={issuer:'ajine_nft',verifiedByNftServer:true,protectedCustomerRecordMatched:true,
 emailChallengeVerified:true,ajineCustomerId:'AJINE-CUSTOMER-12345678-1234-4234-8234-123456789abc',expiresAt:Date.now()+60000};
const identity=nftVerifiedMarketplaceIdentity(session);
assert.equal(identity.accountId,session.ajineCustomerId);
assert.equal(identity.source,'nft_protected_customer_email_verified');
for(const patch of [{issuer:'third_party'},{emailChallengeVerified:false},{protectedCustomerRecordMatched:false},
 {verifiedByNftServer:false},{expiresAt:Date.now()-1000},{ajineCustomerId:'user_abc'},
 {revoked:true}]){
 assert.throws(()=>nftVerifiedMarketplaceIdentity({...session,...patch}),/NFT_CUSTOMER_EMAIL_SESSION_REQUIRED/);
}
let reached=false;
await assert.rejects(()=>submitNftMarketplaceBid({
 nftSession:{...session,emailChallengeVerified:false},
 body:{listingId:'11111111-1111-4111-8111-111111111111',amount:'250.00'},
 database:async()=>{reached=true}
}),/NFT_CUSTOMER_EMAIL_SESSION_REQUIRED/);
assert.equal(reached,false);
console.log('NFT-only marketplace customer admission: PASS');
