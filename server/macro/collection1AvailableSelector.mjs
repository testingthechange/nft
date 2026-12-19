import {randomInt} from 'node:crypto';
import {rareMacroTiers} from '../arenaRoomReservationPolicy.mjs';
import {unavailableMacroPredicate} from './arenaUnavailableSerials.mjs';

// Called inside the Macro print transaction, under its advisory lock.
// Draw from the complete remaining inventory; never silently change odds
// by excluding releases with missing artwork.
export async function selectAvailableCollection1Candidate({db,random=randomInt,selection='normal',rarityTier}={}){
 if(!['normal','common','rare_and_above','tier'].includes(selection)||(selection==='tier'?!rareMacroTiers.includes(rarityTier):rarityTier!==undefined))throw Error('MACRO_SELECTION_MODE_INVALID');
 const {rows}=await db.query(`SELECT j.release_code,j.character_code,j.rarity_tier,j.serial_prefix,
 j.first_serial,j.last_serial,b.on_hand_units
 FROM ajine_private.collection1_inventory_journal j
 JOIN ajine_private.collection1_inventory_balances b USING(release_code,character_code,rarity_tier)
 WHERE j.event_type='OPENING_BALANCE' AND j.account_code='INVENTORY_ASSET'
 ORDER BY j.release_code`);
 if(rows.length!==13||new Set(rows.map(r=>r.release_code)).size!==13)throw Error('MACRO_RELEASE_SET_INVALID');
 const ranges=[];
 let total=0;
 for(const r of rows){
 const first=Number(r.first_serial.slice(-9)),last=Number(r.last_serial.slice(-9));
 const used=(await db.query(`SELECT j.card_serial_id FROM ajine_private.collection1_inventory_journal j WHERE j.release_code=$1 AND ${unavailableMacroPredicate} ORDER BY j.card_serial_id`,[r.release_code])).rows.map(x=>Number(x.card_serial_id.slice(-9)));
 if(!Number.isSafeInteger(first)||!Number.isSafeInteger(last)||first<1||last<first||used.some((n,i)=>!Number.isSafeInteger(n)||n<first||n>last||(i>0&&n<=used[i-1])))throw Error('MACRO_SERIAL_RANGE_INVALID');
 const count=last-first+1-used.length;
 if(count!==Number(r.on_hand_units)||count<0)throw Error('MACRO_BALANCE_MISMATCH');
 ranges.push({r,first,last,used,count});total+=count;
 }
 if(!Number.isSafeInteger(total)||total<1||total>40000000)throw Error('MACRO_CAPACITY_INVALID');
 const eligible=ranges.filter(({r})=>selection==='normal'||(selection==='common'?r.rarity_tier==='Common':selection==='rare_and_above'?rareMacroTiers.includes(r.rarity_tier):r.rarity_tier===rarityTier));
 const eligibleTotal=eligible.reduce((sum,r)=>sum+r.count,0);
 if(!eligibleTotal)throw Error('MACRO_ELIGIBLE_STOCK_EXHAUSTED');
 let ticket=random(eligibleTotal);
 if(!Number.isSafeInteger(ticket)||ticket<0||ticket>=eligibleTotal)throw Error('MACRO_RANDOM_INVALID');
 for(const {r,first,last,used,count} of eligible){
 if(ticket>=count){ticket-=count;continue;}
 let sequence=first+ticket;
 for(const n of used){if(n>sequence)break;sequence++;}
 if(sequence>last)throw Error('MACRO_SELECTION_INVALID');
 return {collectionCode:'STREET-PHARAOHS',releaseCode:r.release_code,characterCode:r.character_code,rarityTier:r.rarity_tier,cardSerialId:r.serial_prefix+'-'+String(sequence).padStart(9,'0'),selectionOnly:true};
 }
 throw Error('MACRO_SELECTION_INVALID');
}

