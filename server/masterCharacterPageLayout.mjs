// Presentation metadata only; all pages continue to use AJINE_Characters.
export const CHARACTER_FIELDS = ['character_code','character_name','rarity_tier','edition_limit','artwork','custom_back_artwork','status'];
export const MASTER_FIELDS = ['master_collection.collection_name',...CHARACTER_FIELDS];
const WIDTHS = {
  'master_collection.collection_name': 200,
  character_code: 132,
  character_name: 290,
  rarity_tier: 142,
  edition_limit: 148,
  artwork: 100,
  custom_back_artwork: 116,
  status: 110,
};
const KNOWN = {
  'STREET-PHARAOHS': 'Collection 1 — Street Pharaohs',
  'SANDBOX-PHARAOHS': 'Collection 2 — Sandbox Pharaohs',
  'SLAB': 'Collection 3 — Slab',
};

export function characterView(group) {
  return {
    ...group,
    bookmark: KNOWN[group.collection_code] || 'Collection — '+group.collection_name+' ('+group.collection_code+')',
    filter: {master_collection:{collection_code:{_eq:group.collection_code}}},
  };
}

export function characterPageLayout(preset = {}, master = false) {
  const fields = master ? MASTER_FIELDS : CHARACTER_FIELDS;
  const query = preset.layout_query || {};
  const options = preset.layout_options || {};
  return {
    layout: 'tabular',
    layout_query: {
      ...query,
      tabular: {
        ...query.tabular,
        fields: [...fields],
        sort: master ? ['master_collection.collection_code','character_code'] : ['character_code'],
        page: 1,
        limit: 100,
      },
    },
    layout_options: {
      ...options,
      tabular: {
        ...options.tabular,
        widths: {...options.tabular?.widths,...Object.fromEntries(fields.map(f=>[f,WIDTHS[f]]))},
        spacing: 'comfortable',
      },
    },
  };
}

export function collectionCharacterOptions(options = {}) {
  return {
    ...options,
    layout: 'table',
    fields: [...CHARACTER_FIELDS],
    tableSpacing: 'comfortable',
    limit: 100,
    sort: 'character_code',
    sortDirection: '+',
    enableLink: true,
    enableSearchFilter: true,
    // Existing characters remain editable, but this view must not relink them.
    enableCreate: false,
    enableSelect: false,
  };
}

// Declare and display quantities independently of actual inventory posting.
export const RELEASE_FIELDS = ['character.character_name','rarity_tier','lifetime_max_supply','collection_serial_count','release_code','collection_serial_first','collection_serial_last'];
export function releaseView(group) {
  const {bookmark}=characterView(group);
  return {...group,bookmark,filter:{character:{master_collection:{collection_code:{_eq:group.collection_code}}}}};
}
export function releasePageLayout(preset={},master=false) {
  const fields=master?['character.master_collection.collection_name',...RELEASE_FIELDS]:RELEASE_FIELDS;
  const query=preset.layout_query||{},options=preset.layout_options||{};
  const widths={'character.master_collection.collection_name':200,'character.character_name':270,rarity_tier:135,lifetime_max_supply:150,collection_serial_count:150,release_code:170,collection_serial_first:330,collection_serial_last:330};
  return {layout:'tabular',layout_query:{...query,tabular:{...query.tabular,fields:[...fields],sort:master?['character.master_collection.collection_code','release_code']:['release_code'],page:1,limit:100}},
    layout_options:{...options,tabular:{...options.tabular,widths:{...options.tabular?.widths,...Object.fromEntries(fields.map(f=>[f,widths[f]]))},spacing:'comfortable'}}};
}
export function labelSerialQty(translations,label){
  const prior=Array.isArray(translations)?translations:[];
  return [...prior.filter(x=>x.language!=='en-US'),{language:'en-US',translation:label}];
}
