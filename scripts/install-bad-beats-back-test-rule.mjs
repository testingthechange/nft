// Explicitly approved sandbox rule; never overwrite existing edition rules.
const token=process.env.AJINE_DIRECTUS_ADMIN_TOKEN;
if(!token||!process.argv.includes('--apply'))throw Error('Admin token and --apply required');
const url='https://directus-on-nft.onrender.com/items/Album_Edition_Rules';
const rule={album_id:'ALBUM-BETA-share_778187',campaign_id:null,rules_version:'bad-beats-arena-test-v1',edition:'Beta 1',rarity:'Common',background_color_name:'Light Grey',background_color_hex:'#E5E7EB',text_color_hex:'#222222',start_copy:1,end_copy:3,edition_quantity:3,design_template:'beta-back-v1',enabled:true};
async function api(u,method='GET',body){const r=await fetch(u,{method,redirect:'error',signal:AbortSignal.timeout(20000),headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});if(!r.ok)throw Error('DIRECTUS_HTTP_'+r.status);return (await r.json()).data;}
const query=new URL(url);query.searchParams.set('filter[album_id][_eq]',rule.album_id);query.searchParams.set('limit','100');
const matches=rows=>rows.length===1&&Object.entries(rule).every(([k,v])=>rows[0][k]===v);
let rows=await api(query);
if(!Array.isArray(rows))throw Error('INVALID_RULE_READ');
if(!rows.length){await api(url,'POST',rule);rows=await api(query);}
if(!matches(rows))throw Error('EXISTING_RULE_CONFLICT');
console.log(JSON.stringify({albumId:rule.album_id,edition:rule.edition,rarity:rule.rarity,first:1,last:3,status:'PASS'}));
