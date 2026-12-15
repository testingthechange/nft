import {createHash} from 'node:crypto';
import {collection1CardSerialId} from '../collections/collection1Serials.mjs';
const hash=v=>createHash('sha256').update(v).digest('hex');
// Caller owns transaction. No inventory mutation.
export async function storeCollection1Artwork(db,{pair,frontBytes,backBytes,release,firstSequence,lastSequence}){
 if(pair?.collectionCode!=='STREET-PHARAOHS'||pair.characterCode!==release?.characterCode||!Number.isSafeInteger(firstSequence)||!Number.isSafeInteger(lastSequence)||firstSequence<1||lastSequence<firstSequence||lastSequence>release.totalCount)throw Error('ARTWORK_RANGE_INVALID');
 collection1CardSerialId({releaseCode:release.releaseCode,sequence:firstSequence});
 if(!Buffer.isBuffer(frontBytes)||!Buffer.isBuffer(backBytes)||hash(frontBytes)!==pair.frontSha256||hash(backBytes)!==pair.backSha256)throw Error('ARTWORK_BYTES_MISMATCH');
 const {pairSha256,published,...data}=pair;
 if(hash(JSON.stringify(data))!==pairSha256)throw Error('ARTWORK_PAIR_HASH_MISMATCH');
 await db.query('INSERT INTO ajine_private.collection1_artwork_versions(pair_sha256,character_code,artwork_version,front_bytes,back_bytes,pair_data) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (pair_sha256) DO NOTHING',[pairSha256,pair.characterCode,pair.artworkVersion,frontBytes,backBytes,JSON.stringify(data)]);
 await db.query('INSERT INTO ajine_private.collection1_artwork_serial_ranges(release_code,first_sequence,last_sequence,pair_sha256) VALUES ($1,$2,$3,$4) ON CONFLICT (release_code,first_sequence) DO NOTHING',[release.releaseCode,firstSequence,lastSequence,pairSha256]);
 const {rows}=await db.query('SELECT last_sequence,pair_sha256 FROM ajine_private.collection1_artwork_serial_ranges WHERE release_code=$1 AND first_sequence=$2',[release.releaseCode,firstSequence]);
 if(rows.length!==1||Number(rows[0].last_sequence)!==lastSequence||rows[0].pair_sha256!==pairSha256)throw Error('ARTWORK_RANGE_ALREADY_BOUND');
 return {pairSha256,firstSequence,lastSequence,inventoryChanged:false};
}
export async function readCollection1SerialArtwork(db,{releaseCode,sequence}){
 const cardSerialId=collection1CardSerialId({releaseCode,sequence});
 const {rows}=await db.query('SELECT v.* FROM ajine_private.collection1_artwork_serial_ranges r JOIN ajine_private.collection1_artwork_versions v USING(pair_sha256) WHERE r.release_code=$1 AND $2 BETWEEN r.first_sequence AND r.last_sequence',[releaseCode,sequence]);
 if(rows.length!==1)throw Error('ARTWORK_SERIAL_NOT_BOUND');
 const v=rows[0];
 if(hash(v.front_bytes)!==v.pair_data.frontSha256||hash(v.back_bytes)!==v.pair_data.backSha256)throw Error('ARTWORK_BYTES_MISMATCH');
 return {...v.pair_data,pairSha256:v.pair_sha256,cardSerialId,frontBytes:v.front_bytes,backBytes:v.back_bytes};
}
