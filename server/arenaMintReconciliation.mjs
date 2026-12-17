// Read-only classification of previously held attempts. Unknown/positive chain
// evidence is never eligible for a new mint. Token IDs are strings or bigint.
export function classifyHeldArenaMint(row,{latestToken,confirmedToken,latestNonce,pendingNonce}={}){
 if(row?.status!=='reconciliation_required')return 'not_held';
 if(row.transaction_hash!=null||row.token_id!=null)return 'recorded_proof_held';
 if(latestToken==null||confirmedToken==null||latestNonce==null||pendingNonce==null) return 'chain_unverified';
 let latest,confirmed,nonce,pending;
 try{latest=BigInt(latestToken);confirmed=BigInt(confirmedToken);nonce=BigInt(latestNonce);pending=BigInt(pendingNonce);}catch{return 'chain_unverified';}
 if(latest<0n||confirmed<0n||nonce<0n||pending<0n)return 'chain_unverified';
 if(latest!==confirmed)return 'chain_unsettled';
 if(latest!==0n)return 'already_minted';
 if(nonce!==pending)return 'pending_transactions';
 return 'unminted';
}

// Avoid leaking RPC URLs, transaction payloads, or private data into logs.
export function arenaMintFailureCode(error){
 const msg=String(error?.message??'');
 if(/^MINT_CONFIRMATION_UNCERTAIN_RECONCILE_0x[0-9a-fA-F]{64}$/.test(msg))return 'MINT_CONFIRMATION_UNCERTAIN';
 const code=String(error?.code??'');
 if(/^[A-Z][A-Z0-9_]{2,80}$/.test(code))return code;
 if(/^[A-Z][A-Z0-9_]{2,100}$/.test(msg))return msg;
 return 'UNCLASSIFIED';
}
export function uncertainMintHash(error){
 return /^MINT_CONFIRMATION_UNCERTAIN_RECONCILE_(0x[0-9a-fA-F]{64})$/.exec(String(error?.message??''))?.[1]??null;
}
