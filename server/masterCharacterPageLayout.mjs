// Presentation metadata only; all pages continue to use AJINE_Characters.
export const CHARACTER_FIELDS = ['character_code','character_name','rarity_tier','artwork','custom_back_artwork','status'];
export const MASTER_FIELDS = ['master_collection.collection_name',...CHARACTER_FIELDS];
const WIDTHS = {
  'master_collection.collection_name': 200,
  character_code: 132,
  character_name: 290,
  rarity_tier: 142,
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
