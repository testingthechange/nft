import React, {useState} from "react";
import "./skinAppWizard.css";

// Local UI rehearsal only. No customer lookup, OTP sending, or stored device identity.
const DEMO_NAME = "Alex Morgan";
const DEMO_CODE = "482915";
const STEPS = ["Find account", "Confirm account", "Verify contact", "Authorize device", "Complete", "Scanner"];
const Button = ({children,onClick,secondary=false,disabled=false,type="button"}) =>
  <button type={type} className={"sw-button"+(secondary?" sw-secondary":"")} onClick={onClick} disabled={disabled}>{children}</button>;

export default function SkinAppWizard(){
 const [step,setStep]=useState(0);
 const [firstName,setFirstName]=useState("");
 const [lastName,setLastName]=useState("");
 const [enableBiometric,setEnableBiometric]=useState(false);
 const [method,setMethod]=useState("email");
 const [code,setCode]=useState("");
 const [device,setDevice]=useState("My phone");
 const [error,setError]=useState("");
 const [scannerId,setScannerId]=useState("");
 const [scannerResult,setScannerResult]=useState(null);
 const [scannerBusy,setScannerBusy]=useState(false);
 const [cameraActive,setCameraActive]=useState(false);
 const videoRef=React.useRef(null);
 const streamRef=React.useRef(null);
 const scanFrameRef=React.useRef(null);
 function stopCamera(){
  if(scanFrameRef.current!==null){cancelAnimationFrame(scanFrameRef.current);scanFrameRef.current=null;}
  if(streamRef.current){for(const track of streamRef.current.getTracks())track.stop();streamRef.current=null;}
  if(videoRef.current)videoRef.current.srcObject=null;
  setCameraActive(false);
 }
 React.useEffect(()=>()=>{if(scanFrameRef.current!==null)cancelAnimationFrame(scanFrameRef.current);streamRef.current?.getTracks().forEach(track=>track.stop());},[]);
 const reset=()=>{stopCamera();setStep(0);setFirstName("");setLastName("");setEnableBiometric(false);setMethod("email");setCode("");setDevice("My phone");setScannerId("");setScannerResult(null);setError("");};
 async function validateId(value){
  if(scannerBusy)return;
  setScannerBusy(true);setScannerResult(null);
  try{
   const r=await fetch("https://ajine-nft-api.onrender.com/api/public/scanner/validate?id="+encodeURIComponent(value.trim()),{
    cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12000)
   });
   const data=await r.json();
   if(!r.ok||data?.ok!==true)throw Error("validation");
   if(data.found===false)setScannerResult({kind:"not_found",title:"ID not found",detail:"This Jingle ID was not found in the NFT registry. It is not confirmed as authentic."});
   else if(data.found===true&&data.result==="registered"&&data.assetType==="jingle"&&data.authenticityVerified===false&&data.ownershipVerified===false)
    setScannerResult({kind:"registered",title:"Jingle ID registered",detail:data.provenanceStatus==="recorded_not_independently_verified"?"A provenance record exists, but ownership and authenticity are not independently verified.":"The ID exists in the registry. Full provenance and current ownership are not yet verified."});
   else throw Error("contract");
  }catch{
   setScannerResult({kind:"unavailable",title:"Validation unavailable",detail:"The registry could not confirm this scan. Please try again later."});
  }finally{setScannerBusy(false);}
 }
 async function startCamera(){
  if(cameraActive){stopCamera();return;}
  if(!navigator.mediaDevices?.getUserMedia||typeof window.BarcodeDetector!=="function"){
   setScannerResult({kind:"unavailable",title:"Camera scanning unavailable",detail:"This browser does not support QR camera detection. Enter a Jingle ID or QR URL below."});return;
  }
  try{
   const detector=new window.BarcodeDetector({formats:["qr_code"]});
   const stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:"environment"},audio:false});
   streamRef.current=stream;setCameraActive(true);setScannerResult(null);
   if(videoRef.current){videoRef.current.srcObject=stream;await videoRef.current.play();}
   let last=0;let checking=false;
   async function frame(t){
    if(!streamRef.current)return;
    if(t-last>330&&!checking&&videoRef.current?.readyState>=2){
     checking=true;last=t;
     try{
      const hits=await detector.detect(videoRef.current);
      if(hits.length){
       const value=hits[0].rawValue||"";
       stopCamera();setScannerId(value.slice(0,512));void validateId(value);return;
      }
     }catch{}
     checking=false;
    }
    scanFrameRef.current=requestAnimationFrame(frame);
   }
   scanFrameRef.current=requestAnimationFrame(frame);
  }catch{
   stopCamera();
   setScannerResult({kind:"unavailable",title:"Camera not available",detail:"Camera permission was denied or QR scanning is unsupported. Enter the ID manually."});
  }
 }
 const next=n=>{setStep(n);setError("");};
 function lookup(e){
  e.preventDefault();
  const normalized=s=>s.trim().replace(/\s+/g," ").toLowerCase();
  if(normalized(firstName)!=="alex"||normalized(lastName)!=="morgan"){
   setError("No demo match. Please re-enter the registered name shown in the sample.");return;
  }
  next(1);
 }
 function verify(e){
  e.preventDefault();
  if(code!==DEMO_CODE){setError("The demo verification code does not match.");return;}
  next(3);
 }
 return <section className="sw-page">
  <div className="sw-header"><span className="section-label">AJINE NFT / APP LAB</span><span className="sw-badge">INTERACTIVE MOCK · NO LIVE DATA</span></div>
  <div className="sw-intro"><div><h1>Every identity<br/>has a <em>story.</em></h1><p>Test the future Skin App onboarding journey on this website. This demo uses an invented customer, simulated messages, optional biometric setup, and an unregistered device.</p></div><div className="sw-sample"><small>TEST CUSTOMER</small><strong>{DEMO_NAME}</strong><p>Enter this name to simulate an existing registration. Any other name shows the unmatched state.</p><small>Not connected to live Directus or Resend</small></div></div>
  <div className="sw-layout">
   <div className="sw-phone"><div className="sw-notch"/><div className="sw-phone-heading"><span className="sw-mark">A</span><b>AJINE</b><small>SKIN APP · PREVIEW</small></div>
    <div className="sw-progress"><span>{step===5?"SKIN APP / SCANNER":"SETUP STEP "+(step+1)+" OF 5"}</span><div><i style={{width:step===5?"100%":(step+1)*20+"%"}}/></div></div>
    <div className="sw-content" aria-live="polite">
     {step===0&&<form onSubmit={lookup} className="sw-form"><small>01 / FIND ACCOUNT</small><h2>Let's find your registration.</h2><p>Enter the name used on the Third Party website. A name is only a lookup hint, not proof of identity.</p><label htmlFor="sw-first-name">First Name</label><input id="sw-first-name" value={firstName} maxLength={50} autoComplete="given-name" onChange={e=>{setFirstName(e.target.value);setError("");}} placeholder="First name"/><label htmlFor="sw-last-name">Last Name</label><input id="sw-last-name" value={lastName} maxLength={50} autoComplete="family-name" onChange={e=>{setLastName(e.target.value);setError("");}} placeholder="Last name"/><Button type="submit">Find my account →</Button></form>}
     {step===1&&<div className="sw-form"><small>02 / ACCOUNT MATCH</small><h2>Is this your registration?</h2><p>In production, a possible match requires private verification before access.</p><div className="sw-match"><span>AM</span><div><b>{DEMO_NAME}</b><small>Potential match · not authenticated</small></div></div><Button onClick={()=>next(2)}>Yes, it's me →</Button><Button secondary onClick={()=>next(0)}>No, re-enter name</Button></div>}
     {step===2&&<div className="sw-form"><small>03 / CONTACT VERIFICATION</small><h2>Choose a verification method.</h2><p>These are simulated options. No real email or SMS is sent.</p><div className="sw-methods"><button type="button" aria-pressed={method==="email"} className={method==="email"?"selected":""} onClick={()=>{setMethod("email");setCode("");}}>Email<small>a••••@example.com</small></button><button type="button" aria-pressed={method==="sms"} className={method==="sms"?"selected":""} onClick={()=>{setMethod("sms");setCode("");}}>SMS<small>••• ••• 0187</small></button></div><form onSubmit={verify} className="sw-form"><div className="sw-code">DEMO CODE <b>{DEMO_CODE}</b><small>No message sent</small></div><label htmlFor="sw-code">Enter six-digit code</label><input id="sw-code" inputMode="numeric" placeholder="••••••" maxLength={6} value={code} onChange={e=>{setCode(e.target.value.replace(/\D/g,"").slice(0,6));setError("");}}/><Button type="submit">Verify →</Button></form></div>}
     {step===3&&<form className="sw-form" onSubmit={e=>{e.preventDefault();if(!device.trim()){setError("Enter a device nickname.");return;}next(4);}}><small>04 / DEVICE SETUP</small><h2>Make this device yours.</h2><p>Preview device enrollment. A real app would use a device-bound key and optional biometric passkey.</p><label htmlFor="sw-device">Device nickname</label><input id="sw-device" maxLength={50} value={device} onChange={e=>{setDevice(e.target.value);setError("");}}/><label className="sw-biometric"><input type="checkbox" checked={enableBiometric} onChange={e=>setEnableBiometric(e.target.checked)}/><span>Enable Face ID or fingerprint for future logins (optional)</span></label><div className="sw-note">{enableBiometric?"Simulated biometric preference only. The actual Skin App will offer a device passkey after identity verification.":"You can skip biometrics and use another secure login method later."} No fingerprint, passkey, hardware identifier, or device data is collected.</div><Button type="submit">Authorize demo device →</Button></form>}
     {step===4&&<div className="sw-form sw-done"><div className="sw-check">✓</div><small>05 / DEMO COMPLETE</small><h2>Your AJINE app is ready.</h2><p>In production, verified ownership would unlock only the customer's authorized collection.</p><div className="sw-summary"><small>CUSTOMER ID</small><b>AJINE-CUSTOMER-DEMO-001</b><small>DEMO DEVICE</small><b>{device}</b><small>BIOMETRIC LOGIN</small><b>{enableBiometric?"Preference selected · Not activated":"Skipped · Can enable later"}</b><small>COLLECTION</small><b>Preview only · No live assets</b></div><Button onClick={()=>next(5)}>Complete Setup → Open Scanner</Button><Button secondary onClick={reset}>Reset Setup</Button></div>}
     {step===5&&<div className="sw-form sw-scanner-page">
       <small>AJINE SKIN APP / SCANNER MOCK</small>
       <h2>Scan. Verify. Discover.</h2>
       <p>Read-only Jingle registry lookup. A registered ID is not proof of current ownership or full collectible authenticity.</p>
       <div className="sw-camera" aria-label="QR camera preview area">
        <video ref={videoRef} className="sw-camera-video" playsInline muted style={{display:cameraActive?"block":"none"}}/><div className="sw-camera-frame" style={{display:cameraActive?"none":"flex"}}><span className="sw-corner-mark">⌗</span><span>QR SCANNER</span><small>{cameraActive?"CAMERA ACTIVE":"CAMERA OFF"}</small></div>
       </div>
       <Button onClick={startCamera}>{cameraActive?"Stop Camera":"Scan QR Code"}</Button>
       <div className="sw-scanner-divider">OR ENTER A JINGLE ID / QR LINK</div>
       <form className="sw-form" onSubmit={e=>{e.preventDefault();if(scannerId.trim())void validateId(scannerId);else setScannerResult({kind:"invalid",title:"ID required",detail:"Enter a Jingle ID or supported AJINE QR URL."});}}>
        <label htmlFor="sw-collectible">Jingle ID or AJINE QR link</label>
        <input id="sw-collectible" value={scannerId} onChange={e=>{setScannerId(e.target.value);setScannerResult(null);}} maxLength={512} placeholder="AJINE-JINGLE-… or QR URL"/>
        <Button type="submit" disabled={scannerBusy}>{scannerBusy?"Checking registry…":"Validate ID →"}</Button>
       </form>
       {scannerResult&&<div className="sw-scanner-result" role="status"><strong>{scannerResult.title}</strong><p>{scannerResult.detail}</p></div>}
       <Button secondary onClick={reset}>Reset Entire Setup</Button>
      </div>}
     {error&&<p className="sw-error" role="alert">{error}</p>}
    </div><div className="sw-phone-foot">● &nbsp; SECURE IDENTITY · PROVENANCE</div>
   </div>
   <aside className="sw-sidebar"><div className="sw-steps">{STEPS.map((title,i)=><div className={"sw-step "+(i===step?"current":i<step?"complete":"")} key={title}><span>{i<step?"✓":String(i+1).padStart(2,"0")}</span><div><b>{title}</b><small>{["Mock name lookup","Confirm possible match","Email or SMS code","Device setup · Optional biometrics","Complete setup and open scanner","Mock QR and collectible ID lookup"][i]}</small></div></div>)}</div><div className="sw-panel"><small className="section-label">REAL INTEGRATION / LATER</small><h3>Independent identity, shared provenance.</h3><p>Third Party registration is already delivered through NFT Gathering to the encrypted AJINE Customer Registry. The future app will have its own login and link to that permanent customer ID.</p><p><b>Not yet connected:</b> encrypted name/contact lookup, AJINE Resend verification email, SMS provider, and device-bound login.</p></div><div className="sw-actions">{step>0&&step<4&&<Button secondary onClick={()=>next(step-1)}>← Back</Button>}<Button secondary onClick={reset}>Reset wizard</Button></div></aside>
  </div>
  <p className="sw-disclaimer">SETUP MOCK — No customer login or identity verification is performed. Scanner validation checks public-safe Jingle registration status through the NFT API, but does not verify ownership or full provenance. Camera frames stay in your browser.</p>
 </section>;
}
