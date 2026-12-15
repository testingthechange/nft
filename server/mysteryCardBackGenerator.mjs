import {createHash} from 'node:crypto';
// Preview only. No assignment, persistence, mint or public artwork URL.
const clean=(v,max=80)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\x00-\x1f\x7f]/.test(v))throw Error('INVALID_CARD_TEXT');return v.trim();};
const esc=v=>v.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
export function generateMysteryCardBack({characterCode,characterName,description,collectionArtwork=false}){
 const code=clean(characterCode),name=clean(characterName),message=clean(description);
 const rows=['BLOCK RADIUS','MYSTERY CARD',name,code,message,collectionArtwork?'STREET PHARAOHS':'TEST PREVIEW - NOT ASSIGNED'];
 const lines=rows.flatMap((v,i)=>(v.match(/.{1,25}/gu)||[]).map((s,j)=>({s,i,j})));
 let y=100;
 const text=lines.map(({s,i})=>{y+=i===0?45:55;return '<text x="300" y="'+y+'" font-size="'+(i===0?26:24)+'">'+esc(s)+'</text>';}).join('');
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900" viewBox="0 0 600 900"><rect width="600" height="900" rx="24" fill="#E5E7EB"/><rect x="24" y="24" width="552" height="852" rx="18" fill="none" stroke="#222222"/><g font-family="Arial,sans-serif" text-anchor="middle" fill="#222222">'+text+'</g></svg>';
 return Object.freeze({svg,artworkSha256:createHash('sha256').update(svg).digest('hex'),template:collectionArtwork?'mystery-back-collection-v1':'mystery-back-preview-v1',preview:!collectionArtwork});
}
