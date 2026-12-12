export async function readMasterCollections({
  token = process.env.AJINE_DIRECTUS_TOKEN
} = {}) {
  if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

  const url = new URL(
    'https://directus-on-nft.onrender.com/items/AJINE_Master_Collections'
  );

  url.searchParams.set('fields',
    'id,collection_code,collection_name,brand,description,artwork,activation_at,status,distribution_enabled'
  );
  url.searchParams.set('sort','id');
  url.searchParams.set('limit','100');

  const collections = [];

  for (let offset = 0; ; offset += 100) {
    url.searchParams.set('offset',String(offset));

    const res = await fetch(url, {
      method:'GET',
      redirect:'error',
      signal:AbortSignal.timeout(20000),
      headers:{Authorization:'Bearer '+token}
    });

    if (!res.ok)
      throw Error('MASTER_COLLECTIONS_READ_FAILED '+res.status);

    const {data} = await res.json();

    if (!Array.isArray(data))
      throw Error('INVALID_COLLECTIONS_RESPONSE');

    collections.push(...data);

    if (data.length < 100) break;
  }

  return JSON.stringify({
    schemaVersion:'mystery.collections.v1',
    source:'AJINE_Master_Collections',
    collections
  });
}
