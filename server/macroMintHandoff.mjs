// Durable post-mint handoff. This queues work only; it never generates,
 // reserves, confirms or distributes a mystery.
const nonempty = v=>typeof v==='string'&&v.trim().length>0;
export async function enqueueMacroMintHandoff(db,{registrationId,albumId,copyNumber,purchaseMode,env=process.env}={}){
 if(env.AJINE_MACRO_MINT_HANDOFF_ENABLED!=='true')return {status:'disabled'};
 if(!nonempty(registrationId)||!nonempty(albumId)||!nonempty(copyNumber)||!['standard','arena'].includes(purchaseMode))throw Error('INVALID_MACRO_HANDOFF');
 const {rows:database}=await db.query('SELECT current_database() AS name');
 if(database[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DATABASE_MISMATCH');
 const {rows:verified}=await db.query(`SELECT 1 FROM public."Abum_Registration" r
 JOIN ajine_private.album_arena_mint_attempts a
 ON a.registration_id=r.registration_id AND a.album_id=r.album_id AND a.copy_number=r.album_copy_number
 WHERE r.registration_id=$1 AND r.album_id=$2 AND r.album_copy_number=$3
 AND r.registration_status='verified' AND a.status='stored'`,[registrationId,albumId,copyNumber]);
 if(verified.length!==1)throw Error('MACRO_HANDOFF_VERIFIED_MINT_REQUIRED');
 // Modern Arena POs printed the whole room before allocation. Never queue a
 // second draw from the legacy post-mint path. Historical and Standard
 // registrations continue through the existing handoff.
 if(purchaseMode==='arena'){
  const {rows:[schema]}=await db.query("SELECT to_regclass('ajine_private.arena_macro_po_receipts') AS receipt_table");
  if(schema?.receipt_table){
   const {rows:receipt}=await db.query('SELECT purchase_order_id FROM ajine_private.arena_macro_po_receipts WHERE album_id=$1',[albumId]);
   if(receipt.length)return {status:'arena_po_already_filled',registrationId,purchaseMode,inventoryChanged:false,deliveryAuthorized:false};
  }
 }
 await db.query(`INSERT INTO ajine_private.macro_original_mint_handoffs
 (registration_id,album_id,copy_number,purchase_mode)
 VALUES ($1,$2,$3,$4) ON CONFLICT (registration_id) DO NOTHING`,[registrationId,albumId,copyNumber,purchaseMode]);
 const {rows}=await db.query(`SELECT album_id,copy_number,purchase_mode,state
 FROM ajine_private.macro_original_mint_handoffs WHERE registration_id=$1`,[registrationId]);
 if(rows.length!==1||rows[0].album_id!==albumId||rows[0].copy_number!==copyNumber||rows[0].purchase_mode!==purchaseMode)throw Error('MACRO_HANDOFF_IDENTITY_CONFLICT');
 return {status:rows[0].state,registrationId,purchaseMode,inventoryChanged:false,deliveryAuthorized:false};
}

