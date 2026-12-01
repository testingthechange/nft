import React, {useState} from "react";
import "./skinAppWizard.css";
import SkinAppCommerce from "./SkinAppCommerce.jsx";
import {MOCK_NFT,simulateMockNftScan} from "./skinAppMockFlow.js";

// Local UI rehearsal only. No customer lookup, OTP sending, or stored device identity.
// Email-only preview. Does not claim a customer identity match or send a real PIN.
const DEMO_CODE = "482915";
const STEPS = ["Find account", "Confirm account", "Verify contact", "Authorize device", "Complete", "Scanner", "Buy & Sell"];
const Button = ({children,onClick,secondary=false,disabled=false,type="button"}) =>
  <button type={type} className={"sw-button"+(secondary?" sw-secondary":"")} onClick={onClick} disabled={disabled}>{children}</button>;

export default function SkinAppWizard(){
 const [step,setStep]=useState(0);
 const [email,setEmail]=useState("");
 const [labToken,setLabToken]=useState("");
 const [customerName,setCustomerName]=useState("");
 const [lookupBusy,setLookupBusy]=useState(false);
 const [emailSent,setEmailSent]=useState(false);
 const [sendBusy,setSendBusy]=useState(false);
 const [enableBiometric,setEnableBiometric]=useState(false);
 const [method,setMethod]=useState("email");
 const [code,setCode]=useState("");
 const [device,setDevice]=useState("My phone");
 const [error,setError]=useState("");
 const [scannerId,setScannerId]=useState("");
 const [scannerResult,setScannerResult]=useState(null);
 const [scanBusy,setScanBusy]=useState(false);
 const [scanScenario,setScanScenario]=useState("owner");
 const [scanRegister,setScanRegister]=useState([]);
 const [ownerAlerts,setOwnerAlerts]=useState([]);
 const [scanAlertEnabled,setScanAlertEnabled]=useState(true);
 const reset=()=>{setLabToken("");setCustomerName("");setStep(0);setEmail("");setEnableBiometric(false);setMethod("email");setCode("");setDevice("My phone");setScannerId("");setScannerResult(null);setScanBusy(false);setScanScenario("owner");setScanRegister([]);setOwnerAlerts([]);setScanAlertEnabled(true);setError("");};
 const next=n=>{setStep(n);setError("");};
 async function checkNft(raw){
  if(scanBusy)return;
  const id=raw.trim();
  if(!id){setScannerResult({title:"NFT identifier required",detail:"Enter a QR link or contract address and token ID."});return;}
  setScanBusy(true);setScannerResult(null);
  try{
   const r=await fetch("https://ajine-nft-api.onrender.com/api/public/nft/scan-validate?id="+encodeURIComponent(id),{
    credentials:"omit",cache:"no-store",signal:AbortSignal.timeout(14000)});
   const data=await r.json();
   if(!r.ok||data?.ok!==true)throw Error("UNAVAILABLE");
   if(data.found===false){
    setScannerResult({title:"NFT not found",detail:"No matching NFT is recorded in the AJINE registry."});
   }else if(data.found===true&&data.assetType==="nft"&&data.registryVerified===true&&data.chainVerified===false){
    const message=data.status==="burn_record_confirmed"?"Burn recorded":data.status==="burn_record_pending"?"Burn pending":data.status==="mint_recorded"?"Mint recorded":"NFT registry record";
    setScannerResult({title:message,detail:"Copy: "+data.copyNumber+" · Token: "+data.tokenId+" · Polygon Amoy. "+data.message+"; current ownership has not been independently verified."});
   }else throw Error("INVALID_CONTRACT");
  }catch{
   setScannerResult({title:"NFT validation unavailable",detail:"The NFT registry could not complete this check. The scan is not verified."});
  }finally{setScanBusy(false);}
 }
 function simulateRegisteredScan(){
  // Demonstration only: NO authenticated AJINE user, Polygon ownership evidence, or NFC proof.
  const simulated=simulateMockNftScan(scanScenario,scanRegister.length+1,scanAlertEnabled);
  const simulatedOwner=scanScenario==="owner";
  const event={...simulated.event,sequence:scanRegister.length+1,subject:MOCK_NFT.slabReference,
    outcome:simulated.event.result,scanner:"Synthetic scenario",source:"NFC placeholder"};
  setScanRegister(prev=>[event,...prev].slice(0,20));
  if(simulated.notification){
   setOwnerAlerts(prev=>[{sequence:event.sequence,subject:"Synthetic NFT slab",
    title:simulated.notification.title,
    reason:simulated.notification.reason,
    detail:"No real owner, scanner identity, device, location, or NFT has been identified. This is a simulated notification."},...prev].slice(0,20));
  }
  setScannerResult({
   title:simulatedOwner?"DEMO: Owner confirmed":scanScenario==="other"?"DEMO: Valid NFT · Not your ownership":"DEMO: Verification incomplete",
   detail:simulatedOwner?
    "Simulated authenticated customer matches the simulated blockchain owner. No real owner, blockchain or chip verification occurred.":
    scanScenario==="other"?"Simulated NFT is valid but the scanning person is not the registered owner. This is not evidence of theft.":"Ownership could not be confirmed in this synthetic scenario. No confirmation issued."
  });
 }
 async function lookup(e){
  e.preventDefault();
  if(!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email.trim())){setError("Enter a valid email address.");return;}
  if(lookupBusy)return;
  setLookupBusy(true);setEmailSent(false);setCustomerName("");setError("");
  try {
   const response=await fetch("https://ajine-nft-api.onrender.com/api/skin/test/account-match",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+labToken},body:JSON.stringify({email:email.trim()}),cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
   const data=await response.json();
   if(!response.ok||data.ok!==true||typeof data.firstName!=="string"||typeof data.lastName!=="string")throw Error("LOOKUP_FAILED");
   setCustomerName(data.firstName+" "+data.lastName);next(1);
  }catch{setError("Registry lookup unavailable. Check lab access and registered email.");}finally{setLookupBusy(false);setLabToken("");}
 }
 async function sendConfirmation(){
  if(sendBusy||emailSent)return;
  setSendBusy(true);setError("");
  try{
   const response=await fetch("https://ajine-nft-api.onrender.com/api/skin/test/send-confirmation",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+labToken},body:JSON.stringify({email:email.trim()}),cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(25000)});
   const data=await response.json();
   if(!response.ok||data.ok!==true)throw Error("SEND_FAILED");
   setEmailSent(true);setLabToken("");
  }catch{setError("Confirmation email unavailable. Check lab access and retry.");}
  finally{setSendBusy(false);}
 }
 function verify(e){
  e.preventDefault();
  if(code!==DEMO_CODE){setError("The demo verification code does not match.");return;}
  next(3);
 }
 return <section className="sw-page">
  <div className="sw-header"><span className="section-label">AJINE NFT / APP LAB</span><span className="sw-badge">OPERATOR LAB · REGISTRY LOOKUP</span></div>
  <div className="sw-intro"><div><h1>Every identity<br/>has a <em>story.</em></h1><p>Enter your registered email to preview Skin App setup. Account lookup and PIN verification will be enabled only after the NFT customer registry can securely match that email.</p></div><div className="sw-sample"><small>ACCOUNT SETUP PREVIEW</small><strong>Registered email only</strong><p>Account 1 and Account 2 can enter their own emails. Operator-authorized registry lookup only. Confirmation email delivery is operator-authorized.</p><small>Identity verification not active</small></div></div>
  <div className="sw-layout">
   <div className="sw-phone"><div className="sw-notch"/><div className="sw-phone-heading"><span className="sw-mark">A</span><b>AJINE</b><small>SKIN APP · PREVIEW</small></div>
    <div className="sw-progress"><span>{step===6?"SKIN APP / BUY & SELL":step===5?"SKIN APP / SCANNER":"SETUP STEP "+(step+1)+" OF 5"}</span><div><i style={{width:step>=5?"100%":(step+1)*20+"%"}}/></div></div>
    <div className="sw-content" aria-live="polite">
     {step===0&&<form onSubmit={lookup} className="sw-form"><small>01 / FIND ACCOUNT</small><h2>Let's find your registration.</h2><p>Enter the email used on Third Party. This operator-only preview checks the NFT customer registry.</p><label htmlFor="sw-email">Email address</label><input id="sw-email" type="email" autoComplete="email" value={email} onChange={e=>{setEmail(e.target.value);setError("");}} placeholder="Email address" required/><label htmlFor="sw-lab-token">Lab access token</label><input id="sw-lab-token" type="password" autoComplete="off" value={labToken} onChange={e=>setLabToken(e.target.value)} required/><Button type="submit" disabled={lookupBusy}>{lookupBusy?"Checking registry…":"Find my account →"}</Button></form>}
     {step===1&&<div className="sw-form"><small>02 / ACCOUNT MATCH</small><h2>Is this you?</h2><p>Registered name retrieved from the NFT Customer Registry.</p><div className="sw-match"><span>?</span><div><b>{customerName}</b><small>Registry match · Mailbox ownership not verified</small></div></div><p>If this is you, we will send a confirmation email to your registered address when you confirm below.</p><div className="sw-note"><strong>Privacy Notice</strong><p>AJINE protects user privacy. During account verification, we will securely check registration information to confirm your account and send a confirmation email. Private customer information is not displayed publicly.</p></div><label htmlFor="sw-send-token">Lab access token (required to send)</label><input id="sw-send-token" type="password" autoComplete="off" value={labToken} onChange={e=>setLabToken(e.target.value)} disabled={sendBusy||emailSent}/><Button onClick={sendConfirmation} disabled={sendBusy||emailSent||!labToken}>{sendBusy?"Sending…":emailSent?"Confirmation email accepted":"Yes, send confirmation email"}</Button><Button secondary disabled={sendBusy} onClick={()=>{setLabToken("");next(0);}}>No, that is not me</Button><p>{emailSent?"Resend accepted the confirmation email. Check your registered inbox. Login verification is not yet enabled.":"This lab sends a real confirmation email, but does not authenticate your account."}</p></div>}
     {step===2&&<div className="sw-form"><small>03 / CONTACT VERIFICATION</small><h2>Choose a verification method.</h2><p>These are simulated options. No real email or SMS is sent, and your entered email is not registered for notifications.</p><div className="sw-methods"><button type="button" aria-pressed={method==="email"} className={method==="email"?"selected":""} onClick={()=>{setMethod("email");setCode("");}}>Email<small>Preview only · No email sent</small></button><button type="button" aria-pressed={method==="sms"} className={method==="sms"?"selected":""} onClick={()=>{setMethod("sms");setCode("");}}>SMS<small>••• ••• 0187</small></button></div><form onSubmit={verify} className="sw-form"><div className="sw-code">DEMO CODE <b>{DEMO_CODE}</b><small>No message sent</small></div><label htmlFor="sw-code">Enter six-digit code</label><input id="sw-code" inputMode="numeric" placeholder="••••••" maxLength={6} value={code} onChange={e=>{setCode(e.target.value.replace(/\D/g,"").slice(0,6));setError("");}}/><Button type="submit">Verify →</Button></form></div>}
     {step===3&&<form className="sw-form" onSubmit={e=>{e.preventDefault();if(!device.trim()){setError("Enter a device nickname.");return;}next(4);}}><small>04 / DEVICE SETUP</small><h2>Make this device yours.</h2><p>Preview device enrollment. A real app would use a device-bound key and optional biometric passkey.</p><label htmlFor="sw-device">Device nickname</label><input id="sw-device" maxLength={50} value={device} onChange={e=>{setDevice(e.target.value);setError("");}}/><label className="sw-biometric"><input type="checkbox" checked={enableBiometric} onChange={e=>setEnableBiometric(e.target.checked)}/><span>Enable Face ID or fingerprint for future logins (optional)</span></label><div className="sw-note">{enableBiometric?"Simulated biometric preference only. The actual Skin App will offer a device passkey after identity verification.":"You can skip biometrics and use another secure login method later."} No fingerprint, passkey, hardware identifier, or device data is collected.</div><Button type="submit">Authorize demo device →</Button></form>}
     {step===4&&<div className="sw-form sw-done"><div className="sw-check">✓</div><small>05 / DEMO COMPLETE</small><h2>Your AJINE app is ready.</h2><p>In production, verified ownership would unlock only the customer's authorized collection.</p><div className="sw-summary"><small>CUSTOMER ID</small><b>AJINE-CUSTOMER-DEMO-001</b><small>DEMO DEVICE</small><b>{device}</b><small>BIOMETRIC LOGIN</small><b>{enableBiometric?"Preference selected · Not activated":"Skipped · Can enable later"}</b><small>COLLECTION</small><b>Preview only · No live assets</b></div><Button onClick={()=>next(5)}>Complete Setup → Open Scanner</Button><Button secondary onClick={reset}>Reset Setup</Button></div>}
     {step===5&&<div className="sw-form sw-scanner-page">
       <small>AJINE SKIN APP / SCANNER MOCK</small>
       <h2>Scan NFT. Validate NFT.</h2>
       <p>Read-only NFT registration and burn status validation. Registry results are not independent Polygon ownership verification.</p>
       <div className="sw-camera" role="img" aria-label="NFT QR camera visual preview. No camera is active.">
        <div className="sw-camera-frame"><span className="sw-corner-mark">⌗</span><span>NFT QR SCANNER</span><small>CAMERA OFF · MANUAL QR LINK ENTRY</small></div>
       </div>
       <Button onClick={()=>setScannerResult({title:"Camera is a mock",detail:"Enter the NFT QR link below to run real, read-only registry validation. Camera scanning will be added later."})}>Scan QR Code (Preview)</Button>
       <div className="sw-scanner-divider">ENTER NFT QR LINK OR CONTRACT:TOKEN</div>
       <form className="sw-form" onSubmit={e=>{e.preventDefault();void checkNft(scannerId);}}>
        <label htmlFor="sw-collectible">NFT contract and token ID, or AJINE QR URL</label>
        <input id="sw-collectible" value={scannerId} onChange={e=>{setScannerId(e.target.value);setScannerResult(null);}} maxLength={1024} placeholder="0xContract:TokenID or AJINE QR link"/>
        <Button type="submit" disabled={scanBusy}>{scanBusy?"Validating…":"Validate NFT →"}</Button>
       </form>
       {scannerResult&&<div className="sw-scanner-result" role="status"><strong>{scannerResult.title}</strong><p>{scannerResult.detail}</p></div>}
       <div className="sw-scan-register">
        <strong>Scan Register · Synthetic NFT data flow</strong><p>Fixture: {MOCK_NFT.copyNumber} · Token {MOCK_NFT.tokenId} · Exported, not burned · NFC chip unprovisioned</p>
        <p>Choose a synthetic person and record a simulated scan result. Real customer identity is not connected.</p>
        <div className="sw-methods">
         <button type="button" className={scanScenario==="owner"?"selected":""} aria-pressed={scanScenario==="owner"} onClick={()=>setScanScenario("owner")}>Owner<small>Simulated match</small></button>
         <button type="button" className={scanScenario==="other"?"selected":""} aria-pressed={scanScenario==="other"} onClick={()=>setScanScenario("other")}>Someone else<small>Simulated non-owner</small></button><button type="button" className={scanScenario==="incomplete"?"selected":""} aria-pressed={scanScenario==="incomplete"} onClick={()=>setScanScenario("incomplete")}>Incomplete<small>No confirmation</small></button>
        </div>
        <Button onClick={simulateRegisteredScan}>Simulate NFC → Record Result</Button>
        <div className="sw-note">An alert is for awareness and deterrence, not an accusation. It does not imply a transfer or theft. Live notifications require verified ownership and an authenticated app session.</div>
        <label className="sw-biometric"><input type="checkbox" checked={scanAlertEnabled} onChange={e=>setScanAlertEnabled(e.target.checked)}/><span>Notify the owner when another device scans their NFT (demo)</span></label>
        <strong>Owner Security Notifications · {ownerAlerts.length}</strong>
        {ownerAlerts.length===0?<p>No simulated owner notifications. Try “Someone else” to see the owner alert.</p>:
         <div className="sw-owner-alerts" role="status">{ownerAlerts.map(alert=><div className="sw-owner-alert" key={alert.sequence}>
           <strong>{alert.title}</strong><small>Demo scan #{alert.sequence} · {alert.subject}</small>
           <p>{alert.reason}</p><small>{alert.detail}</small>
         </div>)}</div>}
        <strong>Mock Scan History · {scanRegister.length} events</strong>
        {scanRegister.length===0?<p>No simulated scans recorded.</p>:<ol className="sw-scan-entries">{scanRegister.map(event=><li key={event.sequence}><span>#{event.sequence} · {event.subject}</span><strong>{event.outcome==="demo_owner_confirmed"?"Owner confirmed (demo)":event.outcome==="demo_valid_nft_not_owner"?"Valid NFT · Not owner (demo)":"Verification incomplete (demo)"}</strong></li>)}</ol>}
       </div>
       <Button onClick={()=>next(6)}>Buy & Sell NFT Slabs →</Button>
       <Button secondary onClick={reset}>Reset Entire Setup</Button>
      </div>}
     {step===6&&<SkinAppCommerce onBack={()=>next(5)}/>}
     {error&&<p className="sw-error" role="alert">{error}</p>}
    </div><div className="sw-phone-foot">● &nbsp; SECURE IDENTITY · PROVENANCE</div>
   </div>
   <aside className="sw-sidebar"><div className="sw-steps">{STEPS.map((title,i)=><div className={"sw-step "+(i===step?"current":i<step?"complete":"")} key={title}><span>{i<step?"✓":String(i+1).padStart(2,"0")}</span><div><b>{title}</b><small>{["Email entry · Lookup pending","Confirm possible match","Email or SMS code","Device setup · Optional biometrics","Complete setup and open scanner","NFT-only registry validation","Mock Buy & Sell workflows"][i]}</small></div></div>)}</div><div className="sw-panel"><small className="section-label">REAL INTEGRATION / LATER</small><h3>Independent identity, shared provenance.</h3><p>Third Party registration is already delivered through NFT Gathering to the encrypted AJINE Customer Registry. The future app will have its own login and link to that permanent customer ID.</p><p><b>Not yet connected:</b> Verification-code validation, SMS provider, and device-bound login.</p></div><div className="sw-actions">{step>0&&step<4&&!sendBusy&&<Button secondary onClick={()=>next(step-1)}>← Back</Button>}<Button secondary disabled={sendBusy} onClick={reset}>Reset wizard</Button></div></aside>
  </div>
  <p className="sw-disclaimer">SETUP MOCK — No real customer login occurs. NFT scanner ID lookup reads NFT registry status but does not verify current ownership or live Polygon transactions. Registry names are available only through operator-authorized lab lookup.</p>
 </section>;
}
