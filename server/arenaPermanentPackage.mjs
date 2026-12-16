import {prepareArenaEditionGathering} from './arenaEditionAssembly.mjs';
import {resolveMacroProductForRoot} from './macro/macroReplacementProduct.mjs';
import {permanentArtifactImage,persistPermanentArtifactProjection} from './permanentArtifactProjection.mjs';

export function assertArenaPermanentMintEnabled(e,env=process.env){
 const share=e?.albumId?.slice('ALBUM-BETA-'.length);
 if(!e?.arena?.purchaseOrderId||!e.microEdition||env.AJINE_ARENA_PERMANENT_DELIVERY_ENABLED!=='true'||
 env.AJINE_ALBUM_ARENA_MINT_ENABLED!=='true'||env.AJINE_ALBUM_ARENA_MINT_SHARE!==share||env.AJINE_ARENA_MACRO_PO_SHARE!==share)throw Error('ARENA_PERMANENT_DELIVERY_DISABLED');
}

const meta=c=>Object.freeze({schemaVersion:'ajine.permanent-mystery.v1',serial:c.serial,characterCode:c.characterCode,releaseCode:c.releaseCode,rarity:c.rarityTier,
 ...(c.collectionCode==='STREET-PHARAOHS'?{}:{collectionCode:c.collectionCode}),pairSha256:c.pairSha256,frontSha256:c.frontSha256,backSha256:c.backSha256,assigned:true,finalized:true});
async function verifiedCardArtwork(db,c,resolve=resolveMacroProductForRoot){
 // Read the specific journal entry committed by this PO, never the selection pool.
 const rows=(await db.query(`SELECT source_reference,transaction_id,card_serial_id,release_code,character_code,rarity_tier FROM ajine_private.collection1_inventory_journal
 WHERE source_reference=$1 AND event_type='PRINT_CONFIRMED' AND account_code='INVENTORY_ASSET'`,[c.requestId])).rows;
 const j=rows[0];
 if(rows.length!==1||j.source_reference!==c.requestId||j.transaction_id!==c.transactionId||j.card_serial_id!==c.rootSerial)throw Error('ARENA_PERMANENT_ROOT_PRINT_MISMATCH');
 const {product,artwork:a}=await resolve(db,{collectionCode:'STREET-PHARAOHS',selectionOnly:true,releaseCode:j.release_code,characterCode:j.character_code,rarityTier:j.rarity_tier,cardSerialId:j.card_serial_id});
 if(product.cardSerialId!==c.serial||['collectionCode','releaseCode','characterCode','rarityTier','macroIntakeRarity'].some(k=>product[k]!==c[k])||
 a.cardSerialId!==c.serial||['frontArtwork','backArtwork','pairSha256','frontSha256','backSha256'].some(k=>a[k]!==c[k]))throw Error('ARENA_PERMANENT_ARTWORK_MISMATCH');
 return {serial:c.serial,...(c.collectionCode==='STREET-PHARAOHS'?{}:{collection_code:c.collectionCode,release_code:c.releaseCode}),artwork_sha256:c.pairSha256,
 front:permanentArtifactImage(a.frontBytes,c.frontSha256),back:permanentArtifactImage(a.backBytes,c.backSha256),assigned:true,finalized:true};
}

// Read the existing paid slot and posted Micro journal through the established
// Gathering adapter. Create only a projection of the committed PO cards.
export async function buildArenaPermanentPackage(db,e,{env=process.env,gather=prepareArenaEditionGathering,resolve=resolveMacroProductForRoot}={}){
 if(!e?.arena?.purchaseOrderId||!e.microEdition)throw Error('ARENA_RECONCILED_PACKAGE_REQUIRED');
 const g=await gather(e,{env}),p=g.macroProduct;
 if(p?.confirmed!==true||p.registrationId!==e.registrationId||p.albumId!==e.albumId||p.copyNumber!==e.copyNumber||p.purchaseOrderId!==e.arena.purchaseOrderId||!g.edition||!p.primary)throw Error('ARENA_RECONCILED_PACKAGE_REQUIRED');
 if(p.secondChance&&(!/^SC-[A-F0-9]{64}$/.test(p.secondChance.secondChanceSerial??'')||p.primary.macroIntakeRarity!=='Common'||p.secondChance.bonus?.serial===p.primary.serial||!p.secondChance.bonus))throw Error('ARENA_PERMANENT_SECOND_CHANCE_MISMATCH');
 const primary=await verifiedCardArtwork(db,p.primary,resolve);
 const bonus=p.secondChance?{...(await verifiedCardArtwork(db,p.secondChance.bonus,resolve)),secondChanceSerial:p.secondChance.secondChanceSerial}:null;
 const payload={schemaVersion:'ajine.permanent-mystery-artifact.v1',registration_id:e.registrationId,album_id:e.albumId,copy_number:e.copyNumber,
 arena_purchase_order_id:e.arena.purchaseOrderId,arena_slot_number:e.arena.slotNumber,card_count:bonus?3:2,...primary,...(bonus?{secondChance:bonus}:{})};
 return {gathering:g,payload,mysteryCard:meta(p.primary),secondChanceCard:bonus?Object.freeze({...meta(p.secondChance.bonus),secondChanceSerial:p.secondChance.secondChanceSerial}):null};
}

async function connectNft(env){
 const {default:pg}=await import('pg');
 if(!env.AJINE_CAMPAIGN_DATABASE_URL)throw Error('ARENA_PACKAGE_DB_REQUIRED');
 const db=new pg.Client({connectionString:env.AJINE_CAMPAIGN_DATABASE_URL,connectionTimeoutMillis:5000,statement_timeout:15000});
 await db.connect();return db;
}
async function verifyNftDb(db){
 if((await db.query('SELECT current_database() AS name')).rows[0]?.name!=='ajine_nft_postgres')throw Error('NFT_DB_MISMATCH');
}
async function existingPrimaryAssembly(db,e,p){
 const rows=(await db.query('SELECT p.* FROM public."Mystery_Card_Preview_Registry" p JOIN public."Abum_Registration" r ON r.registration_id=p.registration_id AND r.album_id=p.album_id AND r.album_copy_number=p.copy_number WHERE p.registration_id=$1 AND p.assembly_status=$2 AND r.registration_status=$2',[e.registrationId,'verified'])).rows;
 const r=rows[0],m=p.mysteryCard;
 if(rows.length!==1||r.album_id!==e.albumId||r.copy_number!==e.copyNumber||r.assignment_ref!==m.serial||r.release_code!==m.releaseCode||r.character_code!==m.characterCode||r.rarity_tier!==m.rarity||r.artwork_pair_sha256!==m.pairSha256||r.front_sha256!==m.frontSha256||r.back_sha256!==m.backSha256)throw Error('ARENA_PERMANENT_ASSEMBLY_REQUIRED');
}

// Before mint: reuse the existing registration/assembly writers and the same
// account delivery table as Standard. No draw, second printer or NFT mint here.
export async function deliverArenaPermanentPackage(db,e,{env=process.env,build=buildArenaPermanentPackage,persist=persistPermanentArtifactProjection,receive,assemble}={}){
 assertArenaPermanentMintEnabled(e,env);
 await verifyNftDb(db);
 const p=await build(db,e,{env});
 if(!receive){({receiveStandardRegistration:receive}=await import('./standardPremintPipeline.mjs'));}
 if(!assemble){({registerStandardAssembly:assemble}=await import('./standardAssemblyOrchestration.mjs'));}
 const reg=await receive(db,{registrationId:e.registrationId,env});
 if(reg?.verified!==true||reg.record?.registration_id!==e.registrationId||reg.record.album_id!==e.albumId||reg.record.album_copy_number!==e.copyNumber)throw Error('ARENA_PERMANENT_REGISTRATION_MISMATCH');
 const assembly=await assemble(db,{verifiedRegistration:reg,confirmedAssignment:p.gathering.macroProduct});
 if(assembly.registryVerified!==true||assembly.assignmentRef!==p.mysteryCard.serial)throw Error('ARENA_PERMANENT_ASSEMBLY_REQUIRED');
 await existingPrimaryAssembly(db,e,p);
 const result=await persist(p.payload,{env,arena:e.arena,apply:true});
 if(result.delivered!==true)throw Error('ARENA_PERMANENT_DELIVERY_REQUIRED');
 return {delivered:true,mysteryCard:p.mysteryCard,secondChanceCard:p.secondChanceCard,inventoryChanged:false};
}

// Metadata is independently reconstructed from the same committed assignment and
// exact delivered artwork. Read-only even after the campaign switches are off.
export async function readArenaPermanentPackage(e,{env=process.env,open=()=>connectNft(env),build=buildArenaPermanentPackage,persist=persistPermanentArtifactProjection}={}){
 const db=await open();
 try{
 await db.query('BEGIN READ ONLY');await verifyNftDb(db);
 const p=await build(db,e,{env});
 await existingPrimaryAssembly(db,e,p);
 const result=await persist(p.payload,{env,arena:e.arena,apply:false});
 if(result.delivered!==true)throw Error('ARENA_PERMANENT_DELIVERY_REQUIRED');
 return {mysteryCard:p.mysteryCard,secondChanceCard:p.secondChanceCard};
 }finally{await db.end();}
}
