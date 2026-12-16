import {characterView} from './masterCharacterPageLayout.mjs';
export const DILUTION_SERIAL_LOG='Dilution_Serial_Log';
const ROOT='STREET-PHARAOHS';
export const DILUTION_FIELDS=['source_serial','destination_serial','destination_character','destination_rarity','macro_intake_rarity','request_id','recorded_at'];
const WIDTHS={destination_collection:180,source_serial:370,destination_serial:345,destination_character:155,destination_rarity:145,macro_intake_rarity:145,request_id:108,recorded_at:185};

// These are disjoint destination collection views of the existing immutable log;
// Street Pharaohs is the source, not another destination partition.
export function dilutionSerialViews(groups,total){
 if(!Array.isArray(groups)||!Number.isSafeInteger(total)||total<0||groups.some(g=>!g.collection_code||!g.collection_name||!Number.isSafeInteger(g.conversion_count)||g.conversion_count<0)||
 new Set(groups.map(g=>g.collection_code)).size!==groups.length||
 groups.reduce((n,g)=>n+g.conversion_count,0)!==total||
 groups.some(g=>g.collection_code===ROOT&&g.conversion_count!==0))throw Error('DILUTION_SERIAL_PARTITION_INCOMPLETE');
 const views=groups.filter(g=>g.collection_code!==ROOT).map(g=>({...g,bookmark:characterView(g).bookmark,filter:{destination_collection:{_eq:g.collection_code}}}));
 if(new Set(views.map(v=>v.bookmark)).size!==views.length)throw Error('DILUTION_SERIAL_BOOKMARK_CONFLICT');
 return views;
}
export function dilutionSerialPageLayout(preset={},master=false){
 const fields=master?['destination_collection',...DILUTION_FIELDS]:DILUTION_FIELDS;
 const q=preset.layout_query||{},o=preset.layout_options||{};
 return {layout:'tabular',layout_query:{...q,tabular:{...q.tabular,fields:[...fields],sort:master?['destination_collection','destination_serial']:['destination_serial'],page:1,limit:100}},
 layout_options:{...o,tabular:{...o.tabular,widths:{...o.tabular?.widths,...Object.fromEntries(fields.map(f=>[f,WIDTHS[f]]))},spacing:'comfortable'}}};
}
