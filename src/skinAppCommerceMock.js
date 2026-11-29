// Synthetic commerce pricing and workflow only. Values are in integer US cents.
// 22% is a provisional previously discussed staff-assisted commission.
export const DEMO_STAFF_COMMISSION_BPS=2200;
export function priceListing(amount){
 const usd=Number(amount);
 if(!Number.isFinite(usd)||usd<=0||Math.abs(Math.round(usd*100)-usd*100)>1e-6)throw Error("INVALID_ASKING_PRICE");
 const askCents=Math.round(usd*100);
 if(askCents<30000)return {tier:"seller_direct",askCents,feeCents:0,buyerCents:askCents,salesReview:false};
 if(askCents<=70000)return {tier:"buyer_service_fee",askCents,feeCents:2500,buyerCents:askCents+2500,salesReview:false};
 const feeCents=Math.round(askCents*DEMO_STAFF_COMMISSION_BPS/10000);
 return {tier:"sales_team_commission",askCents,feeCents,buyerCents:askCents+feeCents,salesReview:true};
}
export function createDemoListing({askingPrice,date,time,confirmed,sequence}){
 if(!confirmed)throw Error("SELLER_CONFIRMATION_REQUIRED");
 const price=priceListing(askingPrice);
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||"")||!/^\d{2}:\d{2}$/.test(time||"")||
  !Number.isFinite(Date.parse(date+"T"+time+":00"))||
  !Number.isInteger(sequence)||sequence<1)throw Error("INVALID_LISTING_DETAILS");
 return {
  id:"DEMO-LIST-"+String(sequence).padStart(4,"0"),nft:"AJINE-SLAB-DEMO-001",
  title:"Demo NFT Slab",seller:"AJINE-CUSTOMER-DEMO-001",
  requestedDate:date,requestedTime:time,
  status:price.salesReview?"pending_sales_review":"pending_seller_email_confirmation",
  buyerVisibility:"preview_only_not_published",
  confirmationEmail:"preview_not_sent",
  backendWrite:"not_performed",
  ...price
 };
}
export function confirmDemoListing(listing){
 if(!listing||listing.confirmationEmail!=="preview_not_sent")throw Error("INVALID_DEMO_LISTING");
 return {...listing,confirmationEmail:"simulated_confirmed",
   status:listing.salesReview?"pending_sales_review":listing.tier==="seller_direct"?
   "seller_transfer_arrangements":"mock_listed_for_buyer_search",
   buyerVisibility:listing.salesReview?"held_for_sales_team":"mock_search_only_not_published"};
}
