import {randomUUID} from 'node:crypto';

// Caller owns the transaction. All Macro consumers must use the same lock.
export async function recordCollection1MacroPrint(db,{requestId,candidate}={}){
 if(typeof requestId!=='string'||!requestId.trim()||candidate?.collectionCode!=='STREET-PHARAOHS'||candidate.selectionOnly!==true)throw Error('INVALID_MACRO_PRINT_REQUEST');
 const {releaseCode,characterCode,rarityTier,cardSerialId}=candidate;
 if(![releaseCode,characterCode,rarityTier,cardSerialId].every(v=>typeof v==='string'&&v.length))throw Error('INVALID_MACRO_CARD');
 await db.query("SELECT pg_advisory_xact_lock(hashtext('collection1-macro-print'))");
 const event='macro-print:'+requestId;
 const prior=(await db.query("SELECT transaction_id,card_serial_id,release_code,character_code,rarity_tier FROM ajine_private.collection1_inventory_journal WHERE event_key=$1 AND account_code='INVENTORY_ASSET'",[event])).rows[0];
 if(prior){
  if(prior.card_serial_id!==cardSerialId||prior.release_code!==releaseCode||prior.character_code!==characterCode||prior.rarity_tier!==rarityTier)throw Error('MACRO_PRINT_RETRY_CONFLICT');
  return {transactionId:prior.transaction_id,cardSerialId,recorded:true,replayed:true};
 }
 const opening=(await db.query("SELECT serial_prefix,first_serial,last_serial FROM ajine_private.collection1_inventory_journal WHERE event_type='OPENING_BALANCE' AND account_code='INVENTORY_ASSET' AND release_code=$1 AND character_code=$2 AND rarity_tier=$3",[releaseCode,characterCode,rarityTier])).rows;
 if(opening.length!==1)throw Error('MACRO_OPENING_RANGE_REQUIRED');
 const range=opening[0];
 if(!cardSerialId.startsWith(range.serial_prefix+'-')||cardSerialId.length!==range.first_serial.length||!/^[0-9]{9}$/.test(cardSerialId.slice(range.serial_prefix.length+1))||cardSerialId<range.first_serial||cardSerialId>range.last_serial)throw Error('MACRO_SERIAL_OUT_OF_RANGE');
 const balance=(await db.query("SELECT on_hand_units FROM ajine_private.collection1_inventory_balances WHERE release_code=$1 AND character_code=$2 AND rarity_tier=$3",[releaseCode,characterCode,rarityTier])).rows[0];
 if(!(Number(balance?.on_hand_units)>0))throw Error('MACRO_STOCK_EXHAUSTED');
 const id=randomUUID();
 // Only the inventory outflow line carries the serial.
 await db.query(`INSERT INTO ajine_private.collection1_inventory_journal
 (transaction_id,line_number,event_key,event_type,account_code,debit_units,credit_units,collection_code,release_code,character_code,rarity_tier,serial_prefix,card_serial_id,source_reference,occurred_at)
 VALUES ($1,1,$2,'PRINT_CONFIRMED','PRINTED_CARDS',1,0,'STREET-PHARAOHS',$3,$4,$5,$6,NULL,$7,now()),
 ($1,2,$2,'PRINT_CONFIRMED','INVENTORY_ASSET',0,1,'STREET-PHARAOHS',$3,$4,$5,$6,$8,$7,now())`,[id,event,releaseCode,characterCode,rarityTier,range.serial_prefix,requestId,cardSerialId]);
 return {transactionId:id,cardSerialId,recorded:true,replayed:false};
}
