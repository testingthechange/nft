import {createHash} from 'node:crypto';
// Pure generator: normalized trusted album and registration inputs only.
// No network, registration hooks, persistence or NFT execution.
const clean=(v,max=200)=>{if(typeof v!=='string'||!v.trim()||v.length>max||/[\u0000-\u001f\u007f]/.test(v))throw Error('INVALID_TEXT');return v.trim();};
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const color=v=>{if(!/^#[0-9a-f]{6}$/i.test(v))throw Error('INVALID_COLOR');return v.toUpperCase();};
const positive=v=>Number.isSafeInteger(v)&&v>0;
const time=s=>Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
export function generateAlbumBack({registration,album,rules}){
 const registration_id=clean(registration.registrationId),album_id=clean(registration.albumId),copy_number=clean(registration.copyNumber);
 const match=/^(?:COPY-BETA-)?([1-9][0-9]*)$/.exec(copy_number);
 const n=Number(match?.[1]);if(!positive(n))throw Error('INVALID_COPY');
 if(album.albumId!==album_id)throw Error('ALBUM_ID_MISMATCH');
 const manifest_id=clean(album.manifestId);
 const applicable=rules.filter(r=>r.enabled===true&&r.album_id===album_id&&(!r.campaign_id||r.campaign_id===registration.campaignId));
 if(applicable.some(r=>!positive(r.start_copy)||!positive(r.end_copy)||r.start_copy>r.end_copy))throw Error('INVALID_EDITION_RANGE');
 const matches=applicable.filter(r=>n>=r.start_copy&&n<=r.end_copy);
 if(matches.length!==1)throw Error('EDITION_RULE_MISSING_OR_AMBIGUOUS');
 const r=matches[0],rules_version=clean(r.rules_version),edition=clean(r.edition),rarity=clean(r.rarity);
 const background_color_name=clean(r.background_color_name),background_color_hex=color(r.background_color_hex),text_color_hex=color(r.text_color_hex);
 const design_template=clean(r.design_template);
 if(design_template!=='beta-back-v1')throw Error('UNKNOWN_TEMPLATE');
 if(background_color_hex===text_color_hex)throw Error('UNREADABLE_COLORS');
 if(!Array.isArray(album.tracks)||!album.tracks.length||album.tracks.length>100)throw Error('INVALID_PLAYLIST');
 const tracks=album.tracks.map(t=>{
  if(t.version!=='album'||!positive(t.durationSeconds)||t.durationSeconds>86400||!Array.isArray(t.featuredArtists))throw Error('INVALID_ALBUM_TRACK');
  return {title:clean(t.title),seconds:t.durationSeconds,guests:t.featuredArtists.map(a=>clean(a)).join(', ')};
 });
 const lines=[];
 function add(v,size=24){for(const chunk of String(v).match(/.{1,54}/gu)||[''])lines.push({value:chunk,size});}
 add(clean(album.title),38);add(clean(album.artist),28);add(edition+' / '+rarity);add('Copy '+copy_number);
 if(r.edition_quantity!=null){if(!positive(r.edition_quantity))throw Error('INVALID_EDITION_QUANTITY');add('Edition quantity: '+r.edition_quantity);}
 tracks.forEach((t,i)=>{add(String(i+1).padStart(2,'0')+'  '+t.title+'  '+time(t.seconds));if(t.guests)add('Featuring: '+t.guests,20);});
 add('Total running time: '+time(tracks.reduce((s,t)=>s+t.seconds,0)));add('BLOCK RADIUS / AJINE',22);
 let y=48;const body=lines.map(l=>{y+=l.size+12;return '<text x="48" y="'+y+'" font-size="'+l.size+'">'+esc(l.value)+'</text>';}).join('');
 const height=Math.max(1000,y+48);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'"><rect width="100%" height="100%" fill="'+background_color_hex+'"/><g font-family="monospace" fill="'+text_color_hex+'">'+body+'</g></svg>';
 return {svg,record:{registration_id,album_id,copy_number,manifest_id,rules_version,edition,rarity,background_color_name,background_color_hex,text_color_hex,design_template,artwork_sha256:createHash('sha256').update(svg).digest('hex'),status:'pending'}};
}
