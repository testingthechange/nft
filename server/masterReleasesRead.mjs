export async function readMasterReleases({
  token = process.env.AJINE_DIRECTUS_TOKEN
} = {}) {
  if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

  const url = new URL(
    'https://directus-on-nft.onrender.com/items/AJINE_Master_Releases'
  );

  url.searchParams.set('fields',[
    'id',
    'release_code',
    'release_name',
    'character',
    'release_type',
    'collaboration_brand',
    'description',
    'rarity_tier',
    'lifetime_max_supply',
    'distribution_weight',
    'artwork',
    'activation_at',
    'deactivation_at',
    'album_scope',
    'eligible_album_ids',
    'status',
    'distribution_enabled'
  ].join(','));

  url.searchParams.set('sort','id');
  url.searchParams.set('limit','100');

  const releases = [];
  const codes = new Set();

  for (let offset = 0; ; offset += 100) {
    url.searchParams.set('offset',String(offset));

    const res = await fetch(url,{
      method:'GET',
      redirect:'error',
      signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+token}
    });

    if (!res.ok)
      throw Error('MASTER_RELEASES_READ_FAILED '+res.status);

    const {data} = await res.json();

    if (!Array.isArray(data))
      throw Error('INVALID_RELEASES_RESPONSE');

    for (const release of data) {
      const code = release.release_code;

      if (typeof code !== 'string' ||
          !code.trim() || codes.has(code))
        throw Error('INVALID_OR_DUPLICATE_RELEASE_CODE');

      codes.add(code);
      releases.push(release);
    }

    if (data.length < 100) break;
  }

  return JSON.stringify({
    schemaVersion:'mystery.releases.v1',
    source:'AJINE_Master_Releases',
    releases
  });
}
