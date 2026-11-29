// Synthetic commerce pricing and workflow only. Values are in integer US cents.
// 22% is a provisional previously discussed staff-assisted commission.
export const DEMO_STAFF_COMMISSION_BPS=2200;
export function priceListing(amount){
 const usd=Number(amount);
 if(!Number.isFinite(usd)||usd<=0||Math.abs(Math.round(usd*100)-usd*100)>1e-6)throw Error("INVALID_ASKING_PRICE");
 const askCents=Math.round(usd*100);
 if(askCents<30000)return {tier:"seller_direct",askCents,feeCents:0,buyerCents:askCents,salesReview:false};
 if(askCents<70000)return {tier:"buyer_service_fee",askCents,feeCents:2500,buyerCents:askCents+2500,salesReview:false};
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

export const DEMO_MARKET_LISTINGS=Object.freeze([
 {id:"DEMO-MARKET-001",nft:"AJINE-SLAB-DEMO-201",title:"Beta Max — Demo Slab 201",seller:"SYNTHETIC_SELLER_201",askCents:22500,feeCents:0,buyerCents:22500,tier:"seller_direct",status:"seller_transfer_arrangements",confirmationEmail:"simulated_confirmed",buyerVisibility:"mock_search_only_not_published"},
 {id:"DEMO-MARKET-002",nft:"AJINE-SLAB-DEMO-202",title:"Beta Max — Demo Slab 202",seller:"SYNTHETIC_SELLER_202",askCents:45000,feeCents:2500,buyerCents:47500,tier:"buyer_service_fee",status:"mock_listed_for_buyer_search",confirmationEmail:"simulated_confirmed",buyerVisibility:"mock_search_only_not_published"},
 {id:"DEMO-MARKET-003",nft:"AJINE-SLAB-DEMO-203",title:"Beta Max — Demo Slab 203",seller:"SYNTHETIC_SELLER_203",askCents:90000,feeCents:19800,buyerCents:109800,tier:"sales_team_commission",status:"mock_listed_for_buyer_search",confirmationEmail:"simulated_confirmed",salesReview:true,reviewStatus:"simulated_approved",buyerVisibility:"mock_search_only_not_published"},
 {id:"DEMO-MARKET-004",nft:"AJINE-SLAB-DEMO-204",title:"Beta Max — Demo Slab 204",seller:"SYNTHETIC_SELLER_204",askCents:120000,feeCents:26400,buyerCents:146400,tier:"sales_team_commission",status:"pending_sales_review",confirmationEmail:"simulated_confirmed",salesReview:true,reviewStatus:"pending",buyerVisibility:"held_for_sales_team"}
]);
export function searchDemoListings(listings,query=""){
 const key=String(query).trim().toLowerCase();
 return listings.filter(item=>["mock_listed_for_buyer_search","seller_transfer_arrangements"].includes(item.status))
  .filter(item=>(item.title+" "+item.nft+" "+item.id).toLowerCase().includes(key));
}
export function submitDemoBid(listing,amount,sequence){
 if(!listing||!["mock_listed_for_buyer_search","seller_transfer_arrangements"].includes(listing.status))throw Error("LISTING_NOT_AVAILABLE");
 const value=priceListing(amount);
 if(!Number.isSafeInteger(sequence)||sequence<1)throw Error("INVALID_BID_SEQUENCE");
 return {id:"DEMO-BID-"+String(sequence).padStart(4,"0"),listingId:listing.id,
  seller:listing.seller,buyer:"SYNTHETIC_BUYER",
  offerCents:value.askCents,estimatedBuyerTotalCents:value.buyerCents,
  estimatedFeeCents:value.feeCents,status:"pending_seller_response_demo",
  backendWrite:"not_performed",payment:"none",transfer:"none"};
}

export function makeDemoSellerOfferNotice(bid,listing){
 if(!bid||!listing||bid.listingId!==listing.id||bid.seller!==listing.seller)
  throw Error("DEMO_OFFER_NOTICE_MISMATCH");
 return {
  id:"DEMO-INBOX-"+bid.id,listingId:listing.id,bidId:bid.id,
  recipient:listing.seller,channel:"in_app_and_email_preview",
  title:"New offer received for your NFT slab",
  card:listing.title,offerCents:bid.offerCents,
  previewStatus:"email_not_sent",read:false,
  status:"seller_response_requested_demo",
  explanatoryText:"Review your buyer's offer in the Skin App. No payment or NFT transfer has occurred."
 };
}
export function respondToDemoBid(bid,decision){
 if(!bid||bid.status!=="pending_seller_response_demo"||
    !["accepted","declined"].includes(decision))throw Error("INVALID_DEMO_BID_RESPONSE");
 return {...bid,status:decision+"_by_seller_demo",payment:"none",transfer:"none"};
}

export function makeDemoSellerAcceptance(bid,{contactMethod,contactValue,confirmed}={}){
 if(!bid||bid.status!=="accepted_by_seller_demo"||confirmed!==true)
  throw Error("SELLER_ACCEPTANCE_CONFIRMATION_REQUIRED");
 if(!["email","text"].includes(contactMethod))throw Error("CONTACT_METHOD_REQUIRED");
 const value=String(contactValue||"").trim();
 if(contactMethod==="email"&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))throw Error("INVALID_CONTACT");
 if(contactMethod==="text"&&!/^\+?[0-9() .-]{7,22}$/.test(value))throw Error("INVALID_CONTACT");
 const quote=priceListing(bid.offerCents/100);
 const route=quote.tier==="seller_direct"?"free_direct_contact":
   quote.tier==="buyer_service_fee"?"stripe_standard_25_fee":"stripe_staff_22_percent";
 return {
  bidId:bid.id,method:contactMethod,contact:value,consent:true,
  route,amountCents:quote.buyerCents,feeCents:quote.feeCents,
  status:route==="free_direct_contact"?"buyer_contact_preview_ready":"stripe_checkout_preview_pending",
  paymentStatus:"not_started",contactDelivery:"preview_not_sent",
  backendWrite:"not_performed",
  // No actual Stripe account has been provisioned for this flow.
  stripeAccount:route==="stripe_staff_22_percent"?"STAFF_COMMISSION_ACCOUNT_NOT_CONFIGURED":
   route==="stripe_standard_25_fee"?"STANDARD_MARKETPLACE_ACCOUNT_NOT_CONFIGURED":null
 };
}
