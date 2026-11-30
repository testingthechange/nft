export async function readDropIntake(campaign){
 const token=process.env.AJINE_CAMPAIGN_SYNC_TOKEN;
 if(!token||token.length<32)throw Error("DROP_INTAKE_CONFIG");
 if(!Number.isSafeInteger(campaign?.id)||campaign.id<1)throw Error("DROP_CAMPAIGN_INVALID");
 const r=await fetch("https://stripe-beta.onrender.com/api/arena/internal/drop-paid?campaignId="+campaign.id,{headers:{Authorization:"Bearer "+token},redirect:"error",signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error("DROP_INTAKE_HTTP_"+r.status);
 const d=await r.json();
 if(d.ok!==true||d.campaignId!==campaign.id||d.currentPoolSize!==campaign.current_pool_size||!Number.isSafeInteger(d.paid)||d.paid<0||!Number.isSafeInteger(d.reserved)||d.reserved<0||d.paid+d.reserved>d.currentPoolSize||!Array.isArray(d.entries)||d.entries.length!==d.paid)throw Error("DROP_INTAKE_COUNTS");
 if(new Set(d.entries.map(e=>e.slot)).size!==d.paid||new Set(d.entries.map(e=>e.jingleId)).size!==d.paid||d.entries.some(e=>!Number.isSafeInteger(e.slot)||e.slot<1||e.slot>d.currentPoolSize||!/^AJINE-JINGLE-[A-F0-9]{64}$/.test(e.jingleId)||typeof e.orderId!=="string"||!e.orderId||typeof e.ownerId!=="string"||!e.ownerId||typeof e.paidAt!=="string"||!Number.isFinite(Date.parse(e.paidAt))))throw Error("DROP_INTAKE_ENTRIES");
 return d;
}
