import {createHash} from 'node:crypto';
// Pure renderer: trusted normalized album-version playlist and approved beta rules only.
// No registration hooks, storage writes, network calls or rarity assignment.
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const str=(s,max=240)=>{if(typeof s!=='string'||!s.trim()||s.length>max||/[\x00-\x1f]/.test(s))throw Error('INVALID_CARD_TEXT');return s.trim();};
const color=s=>{if(typeof s!=='string'||!/^#[0-9a-f]{6}$/i.test(s))throw Error('INVALID_CARD_COLOR');return s;};
const time=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');
const lines=(s,width)=>{const a=Array.from(s),out=[];while(a.length)out.push(a.splice(0,width).join(''));return out;};
export function renderAlbumBackCard({album,registration,rules}){
 const title=str(album.title),artist=str(album.artist),manifestId=str(album.manifestId);
 const registrationId=str(registration.registrationId),albumId=str(registration.albumId),copyNumber=str(registration.copyNumber);
 if(album.albumId!==albumId)throw Error('ALBUM_ID_MISMATCH');
 const n=Number(copyNumber.replace(/^COPY-BETA-/, ''));
 if(!Number.isSafeInteger(n)||n<1||!/^((COPY-BETA-)?[1-9][0-9]*)$/.test(copyNumber))throw Error('INVALID_COPY');
 if(!Array.isArray(rules))throw Error('RULES_REQUIRED');
 const matches=rules.filter(r=>r.enabled===true&&r.album_id===albumId&&Number.isSafeInteger(r.start_copy)&&Number.isSafeInteger(r.end_copy)&&n>=r.start_copy&&n<=r.end_copy);
 if(matches.length!==1)throw Error('EDITION_RULE_MISSING_OR_AMBIGUOUS');
 const r=matches[0],edition=str(r.edition),version=str(r.rules_version),bg=color(r.background_color_hex),fg=color(r.text_color_hex);
 const rarity=r.rarity?str(r.rarity):null;
 if(!Array.isArray(album.tracks)||!album.tracks.length||album.tracks.length>100)throw Error('INVALID_ALBUM_PLAYLIST');
 const tracks=album.tracks.map(t=>{
  if(t.version!=='album'||!Number.isSafeInteger(t.durationSeconds)||t.durationSeconds<1||t.durationSeconds>86400||!Array.isArray(t.featuredArtists))throw Error('INVALID_ALBUM_TRACK');
  return {title:str(t.title),durationSeconds:t.durationSeconds,featuredArtists:t.featuredArtists.map(a=>str(a))};
 });
 let y=64;const elements=[];
 function line(s,x=48,size=30){elements.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'">'+esc(s)+'</text>');y+=size+14;}
 function wrap(s,width,size){for(const part of lines(s,width))line(part,48,size);}
 line('BLOCK RADIUS / AJINE',48,24);
 wrap(title,26,44);wrap(artist,36,30);wrap(edition,36,30);
 if(rarity)wrap(rarity,36,30);
 line('COPY '+copyNumber,48,26);y+=20;
 for(const [i,t] of tracks.entries()){
  wrap(String(i+1).padStart(2,'0')+'  '+t.title+'  '+time(t.durationSeconds),36,30);
  if(t.featuredArtists.length)wrap('feat. '+t.featuredArtists.join(', '),44,24);
 }
 y+=20;line('TOTAL  '+time(tracks.reduce((s,t)=>s+t.durationSeconds,0)),48,28);
 const height=Math.max(1200,y+48);
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="'+height+'" viewBox="0 0 1000 '+height+'"><rect width="100%" height="100%" fill="'+bg+'"/><g fill="'+fg+'" font-family="sans-serif">'+elements.join('')+'</g></svg>';
 return Object.freeze({svg,artworkSha256:createHash('sha256').update(svg).digest('hex'),registrationId,albumId,copyNumber,manifestId,edition,rarity,rulesVersion:version,backgroundColorHex:bg,textColorHex:fg,backgroundColorName:r.background_color_name??null,designTemplate:'beta-svg-v1',status:'preview'});
}
