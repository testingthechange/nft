import React,{useState,useEffect} from 'react';
import './skinAppCommerce.css';
const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
export default function SkinAppCommerce({sessionToken,onBack,initialTab="sell"}){
 const [tab,setTab]=useState(initialTab),[amount,setAmount]=useState(''),[bid,setBid]=useState(''),[selected,setSelected]=useState(''),[query,setQuery]=useState(''),[data,setData]=useState({listings:[],offers:[]}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 async function call(body){
  const r=await fetch('https://ajine-nft-api.onrender.com/api/skin/test/market',{method:'POST',headers:{Authorization:'Bearer '+sessionToken,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(45000)});
  if(r.status===401)throw Error('Session expired. Return to My Account and sign in again.');
  const j=await r.json();if(!r.ok||!j.ok)throw Error('Marketplace request failed.');return j;
 }
 async function run(body={action:'read'}){
  setBusy(true);setMessage('');
  try{const result=await call(body);if(body.action==='read')setData(result);else{setMessage(result.email==='pending'?'Saved. Email delivery pending; do not resubmit.':result.email==='provider_accepted'?'Saved. Notification accepted by email provider.':'Test listing published.');setData(await call({action:'read'}));setAmount('');setBid('');}}
  catch(e){setMessage(e.message);}finally{setBusy(false);}
 }
 useEffect(()=>{run();},[sessionToken]);
 const incoming=data.offers.filter(o=>o.incoming);
 return <div className="sw-commerce"><small>AJINE SKIN APP / MARKETPLACE LAB</small><h2>Buy &amp; Sell NFT Slabs</h2><p>Test cards only. Real account bids and email notifications. No payment or ownership transfer.</p>
 <div className="sw-market-tabs">{[['sell','Seller'],['inbox','Seller Inbox ('+incoming.length+')'],['buy','Buyer'],['bids','Buyer Inbox ('+data.offers.filter(o=>!o.incoming).length+')']].map(([k,label])=><button key={k} disabled={busy} className={tab===k?'selected':''} onClick={()=>{setTab(k);run();}}>{label}</button>)}</div>
 <button disabled={busy} onClick={()=>run()}>Refresh</button>
 {message&&<p role="status">{message}</p>}
 {tab==='sell'&&<form className="sw-market-form" onSubmit={e=>{e.preventDefault();run({action:'list',amount});}}><div className="sw-market-item"><strong>Beta Max — Test Slab</strong><p>Placeholder card; ownership not verified.</p></div><label>Asking price (USD)</label><input type="number" min=".01" step=".01" required value={amount} onChange={e=>setAmount(e.target.value)}/><button disabled={busy}>Publish Test Listing</button>{data.listings.filter(l=>l.mine).map(l=><p key={l.id}>{l.title} · {money(l.ask_cents)} · {l.id}</p>)}</form>}
 {tab==='buy'&&<div className="sw-market-form"><input placeholder="Search test cards" value={query} onChange={e=>setQuery(e.target.value)}/>{data.listings.filter(l=>!l.mine&&(l.title+' '+l.id).toLowerCase().includes(query.toLowerCase())).map(l=><div className="sw-market-item" key={l.id}><strong>{l.title}</strong><p>{money(l.ask_cents)} · Test card</p><button disabled={busy} onClick={()=>setSelected(l.id)}>View Card &amp; Enter Bid</button>{selected===l.id&&<form onSubmit={e=>{e.preventDefault();run({action:'bid',id:l.id,amount:bid});}}><label>Bid (USD)</label><input type="number" min=".01" step=".01" required value={bid} onChange={e=>setBid(e.target.value)}/><button disabled={busy}>Submit Test Bid</button></form>}</div>)}</div>}
 {(tab==='inbox'||tab==='bids')&&<div className="sw-market-form">{data.offers.filter(o=>tab==='inbox'?o.incoming:!o.incoming).map(o=><div key={o.id} className="sw-market-item"><strong>{o.title}</strong><p>{money(o.bid_cents)} · {o.status}</p>{o.incoming&&o.status==='pending'&&<div className="sw-market-tabs">{['accepted','declined'].map(d=><button key={d} disabled={busy} onClick={()=>run({action:'respond',id:o.id,decision:d})}>{d==='accepted'?'Accept':'Decline'}</button>)}</div>}</div>)}</div>}
 <button className="sw-market-back" onClick={onBack}>Back to My Account</button></div>;
}
