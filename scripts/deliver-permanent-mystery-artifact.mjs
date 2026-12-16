import pg from 'pg';
import {deliverStandardPermanentArtifact} from '../server/standardPermanentArtifactDelivery.mjs';
const apply=process.argv.includes('--apply'),id=process.argv.find(x=>/^\d+$/.test(x));
if(!id||apply&&process.env.AJINE_CONFIRM_PERMANENT_ARTIFACT_DELIVERY!=='YES')throw Error('REGISTRATION_AND_CONFIRMATION_REQUIRED');
const env={...process.env,AJINE_COMMERCIAL_WRITE_DATABASE_URL:process.env.AJINE_COMMERCIAL_WRITE_DATABASE_URL||process.env.AJINE_REGISTRATION_DATABASE_URL};
if(!env.AJINE_CAMPAIGN_DATABASE_URL||!env.AJINE_COMMERCIAL_WRITE_DATABASE_URL)throw Error('NFT_AND_COMMERCIAL_DATABASE_URLS_REQUIRED');
const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});
try{await db.connect();console.log(JSON.stringify(await deliverStandardPermanentArtifact(db,{registrationId:id,apply,env})));}finally{await db.end();}
