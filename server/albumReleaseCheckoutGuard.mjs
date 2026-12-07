// Internal service adapter; no HTTP exposure. Use only a trusted NFT database connection.
export async function albumReleaseCheckoutGuard(db,{action,orderId,albumId,manifestId,mode,verifiedTerminalState}={}){
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId||"")||!/^ALBUM-BETA-share_[0-9]+$/.test(albumId||"")||typeof manifestId!=="string"||!manifestId.trim()||!["arena","standard"].includes(mode))throw Error("INVALID_GUARD_IDENTITY");
 const args=[orderId,albumId,manifestId,mode];
 let result;
 if(action==="begin"){
  result=await db.query("SELECT public.ajine_begin_album_release_checkout($1,$2,$3,$4) AS guarded",args);
 }else if(action==="inspect"){
  result=await db.query("SELECT EXISTS(SELECT 1 FROM public.ajine_album_release_checkout_guards g JOIN public.\"AJINE_Album_Campaigns\" c ON c.album_id=g.album_id AND c.manifest_id=g.manifest_id AND c.release_type=g.release_type WHERE g.order_id=$1 AND g.album_id=$2 AND g.manifest_id=$3 AND g.release_type=$4 AND g.state IN ('pending','paid')) AS guarded",args);
 }else if(action==="finish"){
  if(!["paid","expired_unpaid"].includes(verifiedTerminalState))throw Error("VERIFIED_TERMINAL_STATE_REQUIRED");
  result=await db.query("SELECT public.ajine_finish_album_release_checkout($1,$2,$3,$4,$5) AS guarded",[...args,verifiedTerminalState==="paid"]);
 }else throw Error("INVALID_GUARD_ACTION");
 return result.rows.length===1&&result.rows[0].guarded===true;
}
