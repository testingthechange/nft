import {recoverJingleIntake} from '../server/pipeline2JingleIntake.mjs';
import assert from 'node:assert/strict';
try {
 const output=await recoverJingleIntake({reservationId:process.argv[2]});
 assert.equal(output.directus.jingles.length,5);
 assert.deepEqual(output.directus.jingles,output.pipeline2.jingles);
 assert.equal(output.directus.recipientId,output.pipeline2.recipientId);
 console.log('JINGLE_INTAKE_PASS',JSON.stringify({count:5,outputsMatch:true}));
} catch {
 console.error('JINGLE_INTAKE_HELD');
 process.exitCode=1;
}
