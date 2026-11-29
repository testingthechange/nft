import React,{useMemo,useState} from "react";
import {MOCK_NFT} from "./skinAppMockFlow.js";
import {priceListing,createDemoListing,confirmDemoListing} from "./skinAppCommerceMock.js";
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
 const search=listings.filter(item=>item.status==="mock_listed_for_buyer_search"||item.status==="seller_transfer_arrangements")
  .filter(item=>(item.title+" "+item.nft+" "+item.id).toLowerCase().includes(query.trim().toLowerCase()));
 return <div className="sw-commerce">
  <small>AJINE SKIN APP / MARKETPLACE LAB</small>
  <h2>Buy &amp; Sell NFT Slabs</h2>
  <p>Mock resale flow for the physical slab linked to an existing NFT. No real listing, checkout, email or transfer takes place.</p>
  <div className="sw-market-tabs"><button type="button" className={tab==="sell"?"selected":""} onClick={()=>setTab("sell")}>Sell</button><button type="button" className={tab==="buy"?"selected":""} onClick={()=>setTab("buy")}>Buy / Search</button><button type="button" className={tab==="sales"?"selected":""} onClick={()=>setTab("sales")}>Sales Team Queue</button></div>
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
    <p>{pricing.tier==="seller_direct"?"Below $300: after seller confirmation, arrange transfer directly with the buyer.":pricing.tier==="buyer_service_fee"?"$300–$700: buyer search displays asking price plus $25.":"Above $700: buyer total uses asking price plus provisional 22% AJINE commission; sales team review required before publication."}</p>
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
   <input id="sw-buy-query" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search cards or listing ID"/>
   <small>Only simulated seller-confirmed listings are shown. Sales-reviewed listings remain held.</small>
   {search.length?search.map(item=><div key={item.id} className="sw-market-item"><strong>{item.title}</strong><small>{item.id} · {item.nft}</small><p>Buyer price: <b>{dollars(item.buyerCents)}</b></p><small>{item.tier==="seller_direct"?"Seller arranges transfer after confirmation":"Mock buyer search — no checkout enabled"}</small></div>):<p>No confirmed demo listings in buyer search. Create a listing, simulate its email confirmation, then return here.</p>}
  </div>}
  {tab==="sales"&&<div className="sw-market-form">
   <strong>Internal sales-team review queue (mock)</strong>
   <p>Above-$700 requests enter this private queue before they can be published. A real backend write and sales-team routing require authenticated ownership and server-side authorization.</p>
   {listings.filter(x=>x.salesReview).length?listings.filter(x=>x.salesReview).map(item=><div key={item.id} className="sw-market-item"><strong>{item.id} · Review required</strong><small>Seller {item.seller} · {item.nft}</small><p>Ask {dollars(item.askCents)} + commission {dollars(item.feeCents)} = Buyer price {dollars(item.buyerCents)}</p><small>Seller email: {item.confirmationEmail.replaceAll("_"," ")} · Backend: not posted</small></div>):<p>No requests above $700 yet.</p>}
  </div>}
  <p className="sw-market-note">Test data is held in this page only and disappears on reload. No seller email has been sent. Commission is provisional pending business approval.</p>
  <button type="button" className="sw-market-back" onClick={onBack}>Back to NFT Scanner</button>
 </div>;
}
