import {prepareVerifiedArenaRoomIds} from '../server/macroArenaRoomIds.mjs';
const campaignId=Number(process.argv[2]);
const apply=process.argv.includes('--apply');
if(apply&&process.env.AJINE_CONFIRM_ROOM_ID_REGISTRATION!=='YES')throw Error('EXPLICIT_CONFIRMATION_REQUIRED');
const result=await prepareVerifiedArenaRoomIds(campaignId,{apply,idSecret:process.env.AJINE_SECOND_CHANCE_ID_SECRET});
const {ids,...summary}=result;
console.log(JSON.stringify({...summary,idCount:ids?.length??0}));
