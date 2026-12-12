// Read-only classifications from the existing Micro and Macro evidence readers.
// A policy must be explicitly approved by the producer; this adapter never
// approves a policy, commits win/loss evidence, or changes rarity odds.
const nonempty=v=>typeof v==='string'&&v.trim().length>0;
const validInt=v=>Number.isSafeInteger(v)&&v>0;
const copyIndex=value=>{
 if(typeof value!=='string')return null;
 const match=/^(?:([1-9][0-9]*)|COPY-BETA-([1-9][0-9]*))$/.exec(value);
 if(!match)return null;
 const n=Number(match[1]??match[2]);
 return validInt(n)?n:null;
};
function approved(policy,kind){
 if(policy?.status!=='approved'||policy.kind!==kind||
    !nonempty(policy.version)||!/^v[1-9][0-9]*$/.test(policy.version))
  throw Error(kind.toUpperCase()+'_APPROVED_WINNER_POLICY_REQUIRED');
}
export function classifyOriginalArenaMicroEvidence(identity,policy){
 if(identity?.schemaVersion!=='arena.original-micro.verified-identity.v1'||
    identity.verifiedRegistration!==true||identity.won!==null||
    identity.microResultFinalized!==false||identity.eligibleForFinalOutcome!==false)
   throw Error('VERIFIED_MICRO_IDENTITY_REQUIRED');
 approved(policy,'micro');
 const n=copyIndex(identity.copyNumber);
 if(n===null)throw Error('MICRO_COPY_NUMBER_FORMAT_UNSUPPORTED');
 const {firstIssueEnd,milestones,roundNumbers,minRepeatLength,
   minSequenceLength,minPalindromeLength,luckyNumbers,winningGroups}=policy;
 if(!Number.isSafeInteger(firstIssueEnd)||firstIssueEnd<0||
    !Array.isArray(milestones)||!milestones.every(validInt)||
    !Array.isArray(roundNumbers)||!roundNumbers.every(validInt)||
    ![minRepeatLength,minSequenceLength,minPalindromeLength].every(x=>validInt(x)&&x>=2)||
    !Array.isArray(luckyNumbers)||!luckyNumbers.every(validInt)||
    !Array.isArray(winningGroups)||!winningGroups.length)
   throw Error('MICRO_WINNER_POLICY_INVALID');
 const allowed=['first_issue','milestone','round_number','repeating','sequential','palindrome','lucky_clover'];
 if(winningGroups.some(x=>!allowed.includes(x))||new Set(winningGroups).size!==winningGroups.length)
   throw Error('MICRO_WINNER_GROUPS_INVALID');
 const digits=String(n), hits=[];
 if(n<=firstIssueEnd)hits.push('first_issue');
 if(milestones.includes(n))hits.push('milestone');
 if(roundNumbers.includes(n))hits.push('round_number');
 if(digits.length>=minRepeatLength&&[...digits].every(c=>c===digits[0]))hits.push('repeating');
 if(digits.length>=minSequenceLength&&[...digits].every((c,i)=>i===0||Number(c)===Number(digits[i-1])+1))hits.push('sequential');
 if(digits.length>=minPalindromeLength&&digits===digits.split('').reverse().join(''))hits.push('palindrome');
 if(luckyNumbers.includes(n))hits.push('lucky_clover');
 return Object.freeze({
   schemaVersion:'arena.micro.classification-candidate.v1',
   registrationId:identity.registrationId,albumId:identity.albumId,copyNumber:identity.copyNumber,
   numericCopyNumber:n,policyVersion:policy.version,
   qualifyingGroups:Object.freeze(hits),won:hits.some(x=>winningGroups.includes(x)),
   policyApproved:true,producerFinalized:false,persisted:false,
   eligibleForFinalOutcome:false,inventoryChanged:false
 });
}
export function classifyOriginalArenaMacroEvidence(evidence,policy){
 if(evidence?.schemaVersion!=='arena.original-macro.confirmed-evidence.v1'||
    evidence.assignmentConfirmed!==true||evidence.won!==null||
    evidence.winnerPolicyVerified!==false||evidence.eligibleForFinalOutcome!==false)
   throw Error('CONFIRMED_MACRO_EVIDENCE_REQUIRED');
 approved(policy,'macro');
 if(!Array.isArray(policy.allTiers)||!policy.allTiers.length||
    !Array.isArray(policy.winningTiers)||
    policy.allTiers.some(x=>!nonempty(x))||
    new Set(policy.allTiers).size!==policy.allTiers.length||
    new Set(policy.winningTiers).size!==policy.winningTiers.length||
    policy.winningTiers.some(x=>!policy.allTiers.includes(x))||
    !policy.allTiers.includes(evidence.rarityTier))
   throw Error('MACRO_WINNING_TIERS_INVALID');
 return Object.freeze({
   schemaVersion:'arena.macro.classification-candidate.v1',
   registrationId:evidence.registrationId,albumId:evidence.albumId,copyNumber:evidence.copyNumber,
   allocationId:evidence.allocationId,rarityTier:evidence.rarityTier,
   policyVersion:policy.version,won:policy.winningTiers.includes(evidence.rarityTier),
   policyApproved:true,producerFinalized:false,persisted:false,
   eligibleForFinalOutcome:false,inventoryChanged:false
 });
}
