import {registerProcessedJingles} from '../server/pipeline2JingleRegistration.mjs';
import {recoverJingleIntake} from '../server/pipeline2JingleIntake.mjs';
try{
 const id=process.argv[2];
 if(process.argv.includes('--apply')){
  const output=await registerProcessedJingles({reservationId:id});
  console.log('JINGLE_REGISTRATION_PASS',JSON.stringify({count:output.jingles.length,registryConfirmed:output.registryConfirmed}));
 }else{
  const output=await recoverJingleIntake({reservationId:id});
  console.log('JINGLE_INTAKE_PASS',JSON.stringify({count:output.directus.jingles.length}));
 }
}catch(e){console.error('JINGLE_REGISTRATION_HELD',/^JINGLE_[A-Z_]+$/.test(e.message)?e.message:'INTERNAL_ERROR');process.exitCode=1;}
