// Synthetic-only Skin App data flow. No real NFC, owner authentication,
// Polygon call, registry write, customer lookup, or notification delivery.
export const MOCK_NFT=Object.freeze({
  network:"polygon-amoy",chainId:80002,contract:"0x"+"d".repeat(40),
  tokenId:"4242",album:"Demo Album",copyNumber:"COPY-DEMO-001",
  slabReference:"AJINE-SLAB-DEMO-001",chip:"NFC_NOT_PROVISIONED",
  ownerId:"AJINE-CUSTOMER-DEMO-001",exportStatus:"exported_not_burned"
});
export const MOCK_SCENARIOS=Object.freeze(["owner","other","incomplete"]);
export function simulateMockNftScan(scenario,sequence,notify=true){
 if(!MOCK_SCENARIOS.includes(scenario)||!Number.isSafeInteger(sequence)||sequence<1)
  throw Error("INVALID_DEMO_SCAN");
 const outcome=scenario==="owner"?"demo_owner_confirmed":
  scenario==="other"?"demo_valid_nft_not_owner":"demo_verification_incomplete";
 const event={
  id:"DEMO-SCAN-"+String(sequence).padStart(4,"0"),
  source:"NFC_PLACEHOLDER",mode:"synthetic",
  nftKey:MOCK_NFT.contract+":"+MOCK_NFT.tokenId,
  copyNumber:MOCK_NFT.copyNumber,
  actor:scenario==="owner"?"SYNTHETIC_OWNER":
   scenario==="other"?"SYNTHETIC_OTHER_DEVICE":"SYNTHETIC_UNVERIFIED",
  result:outcome,chipVerified:false,chainVerified:false,
  identityVerified:false,recordedToServer:false
 };
 const notification=scenario==="other"&&notify?{
  id:"DEMO-NOTICE-"+String(sequence).padStart(4,"0"),
  scanEventId:event.id,to:"SYNTHETIC_OWNER",
  title:"Your NFT was scanned from another device (demo)",
  reason:"This notice promotes transparency. A scan does not mean a transfer or theft.",
  status:"preview_not_sent"
 }:null;
 return {event,notification};
}
