import React,{useMemo,useState} from "react";
import {MOCK_NFT} from "./skinAppMockFlow.js";
import {priceListing,createDemoListing,confirmDemoListing,DEMO_MARKET_LISTINGS,searchDemoListings,submitDemoBid,makeDemoSellerOfferNotice,respondToDemoBid,makeDemoSellerAcceptance} from "./skinAppCommerceMock.js";
import "./skinAppCommerce.css";
const dollars=cents=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(cents/100);
const formatDate=date=>date?new Date(date+"T12:00:00").toLocaleDateString("en-US",{year:"numeric",month:"short",day:"numeric"}):"";
export default function SkinAppCommerce({onBack}){
 const [tab,setTab]=useState("sell");
 const [asking,setAsking]=useState("");
 const [date,setDate]=useState("");
 const [time,setTime]=useState("");
 const [consent,setConsent]=useState(false);
 const [listings,setListings]=useState([]);
 const [message,setMessage]=useState("");
 const [query,setQuery]=useState("");
 const [selectedId,setSelectedId]=useState("");
 const [bidAmount,setBidAmount]=useState("");
 const [bids,setBids]=useState([]);
 const [sellerInbox,setSellerInbox]=useState([]);
 const [inboxSeller,setInboxSeller]=useState("SYNTHETIC_SELLER_202");
 const [contactMethod,setContactMethod]=useState("email");
 const [contactValue,setContactValue]=useState("");
 const [contactConsent,setContactConsent]=useState(false);
 const [sellerAcceptances,setSellerAcceptances]=useState([]);
 const pricing=useMemo(()=>{try{return asking?priceListing(asking):null}catch{return null}},[asking]);
 function submit(e){
  e.preventDefault();setMessage("");
  try{
   const listing=createDemoListing({askingPrice:asking,date,time,confirmed:consent,sequence:listings.length+1});
   setListings(prev=>[listing,...prev]);setConsent(false);
   setMessage("Listing request saved in this demo only. A confirmation email preview is ready below; no message was sent.");
  }catch(err){setMessage(err.message==="SELLER_CONFIRMATION_REQUIRED"?"Check the seller authorization box.":"Enter a valid sale date, time and asking price.");}
 }
 function confirm(id){
  setListings(prev=>prev.map(item=>item.id===id?confirmDemoListing(item):item));
  setMessage("Email confirmation simulated. No backend listing was published or transferred.");
 }
 const latest=listings[0]||null;
 const inboxOffers=sellerInbox.filter(notice=>notice.recipient===inboxSeller);
 function confirmSellerContact(bid){
  try{
   const acceptance=makeDemoSellerAcceptance(bid,{contactMethod,contactValue,confirmed:contactConsent});
   setSellerAcceptances(prev=>[acceptance,...prev.filter(x=>x.bidId!==bid.id)]);
   setContactConsent(false);setContactValue("");
   setMessage(acceptance.route==="free_direct_contact"?"Contact-sharing preview created. No email/text was sent.":"Stripe checkout route preview created. No payment link, account or transfer was created.");
  }catch{setMessage("Seller must confirm sharing a valid email address or phone number.");}
 }
 function respond(id,decision){
  setBids(prev=>prev.map(bid=>bid.id===id?respondToDemoBid(bid,decision):bid));
  setSellerInbox(prev=>prev.map(note=>note.bidId===id?{...note,read:true,status:decision+"_by_seller_demo"}:note));
  setContactConsent(false);setContactValue("");
  setMessage("Seller response simulated. If accepted, seller must confirm contact details. No payment or NFT transfer.");
 }
 const search=searchDemoListings([...DEMO_MARKET_LISTINGS,...listings],query);
 const selected=search.find(item=>item.id===selectedId)||null;
 const offerPrice=useMemo(()=>{try{return bidAmount?priceListing(bidAmount):null}catch{return null}},[bidAmount]);
 function submitBid(e){
  e.preventDefault();
  try{
   const bid=submitDemoBid(selected,bidAmount,bids.length+1);
   const notice=makeDemoSellerOfferNotice(bid,selected);
   setBids(prev=>[bid,...prev]);setSellerInbox(prev=>[notice,...prev]);setBidAmount("");
   setMessage("Bid recorded in this mock. A seller inbox entry and email preview were generated; no email was sent.");
  }catch{setMessage("Select a valid listing and enter a positive dollar bid.");}
 }
 return <div className="sw-commerce">
  <small>AJINE SKIN APP / MARKETPLACE LAB</small>
  <h2>Buy &amp; Sell NFT Slabs</h2>
  <p>Mock resale flow for the physical slab linked to an existing NFT. No real listing, checkout, email or transfer takes place.</p>
  <div className="sw-market-tabs"><button type="button" className={tab==="sell"?"selected":""} onClick={()=>setTab("sell")}>Sell</button><button type="button" className={tab==="buy"?"selected":""} onClick={()=>setTab("buy")}>Buy / Search</button><button type="button" className={tab==="inbox"?"selected":""} onClick={()=>setTab("inbox")}>Seller Inbox ({sellerInbox.length})</button><button type="button" className={tab==="sales"?"selected":""} onClick={()=>setTab("sales")}>Sales Team Queue</button></div>
  {tab==="sell"&&<form className="sw-market-form" onSubmit={submit}>
   <div className="sw-market-item"><strong>{MOCK_NFT.slabReference}</strong><small>{MOCK_NFT.copyNumber} · Synthetic NFT · Not chain verified</small></div>
   <label htmlFor="sw-market-date">Proposed sale date</label>
   <input id="sw-market-date" type="date" value={date} onChange={e=>setDate(e.target.value)} required/>
   <label htmlFor="sw-market-time">Proposed sale time</label>
   <input id="sw-market-time" type="time" value={time} onChange={e=>setTime(e.target.value)} required/>
   <label htmlFor="sw-market-price">Seller asking price (USD)</label>
   <input id="sw-market-price" type="number" min="0.01" step="0.01" value={asking} onChange={e=>setAsking(e.target.value)} placeholder="e.g. 450.00" required/>
   {pricing&&<div className="sw-market-pricing">
    <div><span>Asking price</span><b>{dollars(pricing.askCents)}</b></div>
    <div><span>{pricing.tier==="seller_direct"?"Added fee":pricing.tier==="buyer_service_fee"?"Buyer service fee":"Provisional AJINE commission (22%)"}</span><b>{dollars(pricing.feeCents)}</b></div>
    <div className="sw-market-total"><span>Buyer-visible total</span><b>{dollars(pricing.buyerCents)}</b></div>
    <p>{pricing.tier==="seller_direct"?"Below $300: after seller confirmation, arrange transfer directly with the buyer.":pricing.tier==="buyer_service_fee"?"$300–$699.99: buyer search displays asking price plus $25. At $700, sales-assisted commission applies.":"$700 and above: buyer total uses asking price plus provisional 22% AJINE commission; sales team review required before publication."}</p>
   </div>}
   <label className="sw-market-check"><input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/><span>Yes, I want to post this card for sale. I authorize this listing request and understand confirmation is required.</span></label>
   <button type="submit" disabled={!pricing||!date||!time||!consent}>Request Sale Listing (Demo)</button>
  </form>}
  {message&&<div className="sw-market-msg" role="status">{message}</div>}
  {tab==="sell"&&latest&&<div className="sw-market-item">
   <small>SIMULATED SELLER EMAIL</small><strong>Confirm your NFT slab listing</strong>
   <p>Listing {latest.id} · {formatDate(latest.requestedDate)} at {latest.requestedTime} · Asking {dollars(latest.askCents)} · Buyer total {dollars(latest.buyerCents)}</p>
   <small>Status: {latest.status.replaceAll("_"," ")} · Email: {latest.confirmationEmail.replaceAll("_"," ")}</small>
   {latest.confirmationEmail==="preview_not_sent"&&<button type="button" onClick={()=>confirm(latest.id)}>Simulate Seller Email Confirmation</button>}
  </div>}
  {tab==="buy"&&<div className="sw-market-form">
   <label htmlFor="sw-buy-query">Search NFT slabs</label>
   <input id="sw-buy-query" value={query} onChange={e=>{setQuery(e.target.value);setSelectedId("");}} placeholder="Search Beta Max, card, or listing ID"/>
   <small>Sample catalog plus seller-confirmed mock listings. Sales-team pending cards are withheld.</small>
   <p>{search.length} matching mock listing{search.length===1?"":"s"}</p>
   {search.length?search.map(item=><div key={item.id} className="sw-market-item">
    <strong>{item.title}</strong><small>{item.id} · {item.nft}</small>
    <p>Buyer price: <b>{dollars(item.buyerCents)}</b></p>
    <button type="button" onClick={()=>{setSelectedId(item.id);setBidAmount("");setMessage("");}}>View Card &amp; Enter Bid</button>
   </div>):<p>No matching demo cards. Try searching Beta Max or clear the search.</p>}
   {selected&&<div className="sw-market-item">
    <small>SELECTED NFT SLAB / DEMO</small><strong>{selected.title}</strong>
    <p>Asking {dollars(selected.askCents)} + fee {dollars(selected.feeCents)}</p>
    <p>Buyer-visible total: <b>{dollars(selected.buyerCents)}</b></p>
    <form className="sw-market-form" onSubmit={submitBid}>
     <label htmlFor="sw-market-bid">Your bid in USD (before fees)</label>
     <input id="sw-market-bid" type="number" min="0.01" step="0.01" value={bidAmount} onChange={e=>setBidAmount(e.target.value)} placeholder="Your offer" required/>
     {offerPrice&&<div className="sw-market-pricing">
      <div><span>Bid</span><b>{dollars(offerPrice.askCents)}</b></div>
      <div><span>Estimated fee</span><b>{dollars(offerPrice.feeCents)}</b></div>
      <div className="sw-market-total"><span>Estimated buyer total</span><b>{dollars(offerPrice.buyerCents)}</b></div>
     </div>}
     <button type="submit" disabled={!offerPrice}>Submit Bid (Demo)</button>
    </form>
   </div>}
   {bids.length>0&&<div className="sw-market-item"><strong>My Bids · Demo</strong>
    {bids.map(bid=><p key={bid.id}>{bid.id} · {bid.listingId} · Bid {dollars(bid.offerCents)} · {bid.status.replaceAll("_"," ")}</p>)}
   </div>}
  </div>}
  {tab==="inbox"&&<div className="sw-market-form">
    <strong>Seller Offers Inbox · Demo</strong>
    <p>Choose a simulated seller account to view only its incoming offers. This is a preview, not real authentication.</p>
    <label htmlFor="sw-seller-account">Demo seller account</label>
    <select id="sw-seller-account" value={inboxSeller} onChange={e=>setInboxSeller(e.target.value)}>
     {[...new Set([...DEMO_MARKET_LISTINGS,...listings].map(x=>x.seller))].map(id=><option key={id} value={id}>{id}</option>)}
    </select>
    <p>{inboxOffers.length} offer notification{inboxOffers.length===1?"":"s"}</p>
    {inboxOffers.length?inboxOffers.map(note=>{
     const bid=bids.find(x=>x.id===note.bidId);
     return <div className="sw-market-item" key={note.id}>
      <small>IN-APP OFFER · {note.id}</small>
      <strong>{note.title}</strong>
      <p>{note.card} · Listing {note.listingId}</p>
      <p>Buyer bid: <b>{dollars(note.offerCents)}</b></p>
      <small>Response: {note.status.replaceAll("_"," ")} · No money collected</small>
      <div className="sw-market-msg"><small>SELLER EMAIL PREVIEW · NOT SENT</small><p>Subject: New offer on your AJINE NFT slab</p><p>A buyer has offered {dollars(note.offerCents)} for {note.card}. Open your Skin App inbox to review. No transfer or sale has happened.</p></div>
      {bid?.status==="pending_seller_response_demo"&&<div className="sw-market-tabs">
       <button type="button" onClick={()=>respond(bid.id,"accepted")}>Accept Offer (Demo)</button>
       <button type="button" onClick={()=>respond(bid.id,"declined")}>Decline Offer (Demo)</button>
      </div>}
      {bid?.status==="accepted_by_seller_demo"&&<div className="sw-market-form">
       <strong>Seller acceptance · Confirm contact preference</strong>
       <p>Choose how the buyer may contact you. Your details are not visible in public search. The demo does not actually send them.</p>
       <div className="sw-market-tabs">
        <button type="button" className={contactMethod==="email"?"selected":""} onClick={()=>{setContactMethod("email");setContactValue("");setContactConsent(false);}}>Email me</button>
        <button type="button" className={contactMethod==="text"?"selected":""} onClick={()=>{setContactMethod("text");setContactValue("");setContactConsent(false);}}>Text me</button>
       </div>
       <label htmlFor={"sw-seller-contact-"+bid.id}>{contactMethod==="email"?"Contact email":"Mobile number"}</label>
       <input id={"sw-seller-contact-"+bid.id} type={contactMethod==="email"?"email":"tel"} value={contactValue} onChange={e=>{setContactValue(e.target.value);setContactConsent(false);}} placeholder={contactMethod==="email"?"seller@example.com":"+1 555 000 0000"}/>
       <label className="sw-market-check"><input type="checkbox" checked={contactConsent} onChange={e=>setContactConsent(e.target.checked)}/><span>I confirm my acceptance and authorize sharing this contact method only with the buyer for this bid, after any required payment.</span></label>
       <button type="button" disabled={!contactConsent||!contactValue.trim()||sellerAcceptances.some(a=>a.bidId===bid.id)} onClick={()=>confirmSellerContact(bid)}>Confirm Seller Acceptance (Demo)</button>
       {sellerAcceptances.filter(a=>a.bidId===bid.id).map(a=><div className="sw-market-item" key={a.bidId}>
        <strong>{a.route==="free_direct_contact"?"Free tier — Direct contact":"Stripe payment routing preview"}</strong>
        <p>Accepted bid {dollars(bid.offerCents)} · Buyer total {dollars(a.amountCents)} · Fee {dollars(a.feeCents)}</p>
        <small>{a.route==="free_direct_contact"?"Seller contact-sharing preview only — no message sent.":a.route==="stripe_standard_25_fee"?"Stripe marketplace $25 fee route · Not connected.":"Separate sales-assisted 22% Stripe route · Not connected."}</small>
        <small>Contact: {a.method==="email"?"email":"text"} selected · Private field, never displayed to buyer search</small>
       </div>)}
      </div>}
     </div>;
    }):<p>No bids for this seller yet. Go to Buy / Search, open a card and submit a demo bid.</p>}
   </div>}
  {tab==="sales"&&<div className="sw-market-form">
   <strong>Internal sales-team review queue (mock)</strong>
   <p>Above-$700 requests enter this private queue before they can be published. A real backend write and sales-team routing require authenticated ownership and server-side authorization.</p>
   {listings.filter(x=>x.salesReview).length?listings.filter(x=>x.salesReview).map(item=><div key={item.id} className="sw-market-item"><strong>{item.id} · Review required</strong><small>Seller {item.seller} · {item.nft}</small><p>Ask {dollars(item.askCents)} + commission {dollars(item.feeCents)} = Buyer price {dollars(item.buyerCents)}</p><small>Seller email: {item.confirmationEmail.replaceAll("_"," ")} · Backend: not posted</small></div>):<p>No requests above $700 yet.</p>}
  </div>}
  <p className="sw-market-note">Test data is held in this page only and disappears on reload. No email or text has been sent, and neither resale Stripe route is connected. Commission is provisional pending business approval.</p>
  <button type="button" className="sw-market-back" onClick={onBack}>Back to NFT Scanner</button>
 </div>;
}
