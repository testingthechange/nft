import {resolveRegisteredSkinCustomer} from '../server/encryptedCustomerRegistration.mjs';
try {
 const email=process.env.SKIN_TEST_EMAIL;
 if(!email) throw Error('MISSING_EMAIL');
 const result=await resolveRegisteredSkinCustomer(email);
 const checks={emailMatch:result?.email===email.trim().toLowerCase(),decryption:Boolean(result),firstNameReady:Boolean(result?.firstName),lastNameReady:Boolean(result?.lastName),activeAccount:Boolean(result?.accountId)};
 console.log(JSON.stringify(checks));
 if(!Object.values(checks).every(Boolean))process.exitCode=1;
 else console.log('PASS');
} catch {console.log('FAIL: lookup unavailable or configuration invalid');process.exitCode=1;}
