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
 let y=60;
 const txt=(v,x,size,extra='')=>lines.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'" '+extra+'>'+esc(v)+'</text>');
 const wrap=(v,x,size,max,extra='')=>{for(const chunk of String(v).match(new RegExp('.{1,'+max+'}','gu'))||['']){y+=size+12;txt(chunk,x,size,extra);}};
 const divider=()=>{y+=28;lines.push('<path d="M60 '+y+' H1140" stroke="'+text_color_hex+'" stroke-opacity=".3"/>');y+=24;};
 const roman=['','I','II','III','IV','V','VI','VII','VIII','IX','X'];
 const e=/^Beta (\\d+)$/.exec(edition);
 wrap(clean(album.title),60,52,30,'font-weight="700"');
 wrap(clean(album.artist),60,30,55);
 divider();
 y+=24;txt('EDITION',60,22);txt('RARITY',620,22);
 y+=48;txt(e&&roman[Number(e[1])]||edition,60,38,'font-weight="700"');txt(rarity,620,38,'font-weight="700"');
 y+=50;txt('Copy #'+String(n).padStart(3,'0'),60,30);
 if(r.edition_quantity!=null){if(!positive(r.edition_quantity))throw Error('INVALID_EDITION_QUANTITY');txt('Edition quantity: '+r.edition_quantity,1140,26,'text-anchor="end"');}
 divider();y+=24;txt('TRACKLIST',60,22,'font-weight="700"');
 tracks.forEach((t,i)=>{y+=44;txt(String(i+1).padStart(2,'0'),60,26);txt(time(t.seconds),1140,28,'text-anchor="end"');const chunks=t.title.match(/.{1,35}/gu)||[''];chunks.forEach((chunk,j)=>{if(j)y+=36;txt(chunk,130,28);});if(t.guests)wrap('Featuring: '+t.guests,130,22,55,'opacity=".75"');});
 divider();y+=30;txt('Total running time: '+time(tracks.reduce((s,t)=>s+t.seconds,0)),60,28);y+=70;txt('BLOCK RADIUS / AJINE',600,24,'text-anchor="middle" font-weight="700"');
 const height=Math.max(1200,y+60);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="'+height+'" viewBox="0 0 1200 '+height+'"><rect width="100%" height="100%" fill="'+background_color_hex+'"/><g font-family="Arial, sans-serif" fill="'+text_color_hex+'">'+lines.join('')+'</g></svg>';
 return {svg,record:{registration_id,album_id,copy_number,manifest_id,rules_version,edition,rarity,background_color_name,background_color_hex,text_color_hex,design_template,artwork_sha256:createHash('sha256').update(svg).digest('hex'),status:'pending'}};
}
