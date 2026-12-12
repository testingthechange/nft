import {readFinalizedArenaSecondChanceProposal} from './arenaSecondChanceFinalizedOutcomeRead.mjs';
import {prepareMacroRoomSecondChanceIds} from './macroRoomSecondChanceIds.mjs';
// Explicit operator call; never hooked to automatic drop execution.
export async function prepareVerifiedArenaRoomIds(campaignId,{idSecret,apply=false,readProposal=readFinalizedArenaSecondChanceProposal,prepareIds=prepareMacroRoomSecondChanceIds,proposalOptions={}}={}){
 if(!Number.isSafeInteger(campaignId)||campaignId<1)throw Error('INVALID_CAMPAIGN_ID');
 const p=await readProposal(campaignId,proposalOptions);
 if(p?.schemaVersion!=='arena.second-chance.directus-proposal.v1'||String(p.campaignId)!==String(campaignId)||typeof p.dropExecutionId!=='string'||!p.dropExecutionId||p.assigned!==false||p.issued!==false||p.inventoryChanged!==false||!Number.isSafeInteger(p.secondChanceSelected)||p.secondChanceSelected<0||!Array.isArray(p.selections)||p.selections.length!==p.secondChanceSelected)throw Error('INVALID_VERIFIED_PROPOSAL');
 const roomId=campaignId+':'+p.dropExecutionId;
 const count=p.secondChanceSelected;
 if(!apply||count===0)return {roomId,count,registered:false,inventoryChanged:false,distributionActive:false};
 const result=await prepareIds({roomId,count},{secret:idSecret});
 return {...result,distributionActive:false};
}
