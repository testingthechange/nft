export async function readMasterCharacters({
  token = process.env.AJINE_DIRECTUS_TOKEN
} = {}) {
  if (!token) throw Error('DIRECTUS_TOKEN_REQUIRED');

  const url = new URL(
    'https://directus-on-nft.onrender.com/items/AJINE_Characters'
  );

  url.searchParams.set('fields',
    'id,character_code,character_name,status,master_collection,artwork,description'
  );
  url.searchParams.set('sort','id');
  url.searchParams.set('limit','100');

  const characters = [];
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
      throw Error('MASTER_CHARACTERS_READ_FAILED '+res.status);

    const {data} = await res.json();

    if (!Array.isArray(data))
      throw Error('INVALID_CHARACTERS_RESPONSE');

    for (const character of data) {
      const code = character.character_code;

      if (typeof code !== 'string' || !code.trim() || codes.has(code))
        throw Error('INVALID_OR_DUPLICATE_CHARACTER_CODE');

      codes.add(code);
      characters.push(character);
    }

    if (data.length < 100) break;
  }

  return JSON.stringify({
    schemaVersion:'mystery.characters.v1',
    source:'AJINE_Characters',
    characters
  });
}
