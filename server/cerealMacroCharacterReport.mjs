// Beta-only release identity scope, verified against the existing Macro release registry.
// The report reader already has access to supply, but not private release metadata.
// Never infer character identity from a rarity tier or create inventory here.
const collection = "SANDBOX-PHARAOHS";
const edition = "GLOBAL-MACRO-I";
export const sandboxCharacterReleases = Object.freeze([
  {
    "id": "8474a3f6-7801-43f0-9d24-0bb2afca4d3e",
    "code": "SBX-05-R1",
    "character": "Sandbox Uncommon",
    "rarity": "Uncommon"
  },
  {
    "id": "05263f06-69da-4833-9f14-340fd3659691",
    "code": "SBX-04-R1",
    "character": "Sandbox Rare",
    "rarity": "Rare"
  },
  {
    "id": "39358d63-9e86-43c7-ab92-33da0590b87b",
    "code": "SBX-03-R1",
    "character": "Sandbox Medium Rare",
    "rarity": "Medium Rare"
  },
  {
    "id": "613f504c-85dd-455f-b77d-0c004f1d6e62",
    "code": "SBX-02-R1",
    "character": "Sandbox Ultra Rare",
    "rarity": "Ultra Rare"
  },
  {
    "id": "10632843-6bb3-489d-9cdb-d08f8e371e2c",
    "code": "SBX-01-R1",
    "character": "Sandbox Legendary",
    "rarity": "Legendary"
  }
].map(Object.freeze));

const units = value => {
  if ((typeof value !== "number" && typeof value !== "string") || !/^\d+$/.test(String(value))) throw Error("INVALID_CHARACTER_UNITS");
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 0) throw Error("INVALID_CHARACTER_UNITS");
  return n;
};

export function projectSandboxCharacters(rows) {
  if (!Array.isArray(rows) || rows.length !== sandboxCharacterReleases.length) throw Error("CHARACTER_SUPPLY_UNVERIFIED");
  const byId = new Map(rows.map(row => [row.release_id, row]));
  if (byId.size !== rows.length) throw Error("CHARACTER_SUPPLY_UNVERIFIED");
  const characters = sandboxCharacterReleases.map(release => {
    const row = byId.get(release.id);
    if (!row || row.edition_code !== edition || row.rarity_tier !== release.rarity) throw Error("CHARACTER_IDENTITY_MISMATCH");
    const quantity = units(row.lifetime_max_supply), pulled = units(row.confirmed_count), pending = units(row.reserved_count);
    if (quantity < 1 || pulled + pending > quantity) throw Error("CHARACTER_SUPPLY_UNRECONCILED");
    return { code: release.code, character: release.character, rarity: release.rarity, quantity, pulled, pending, remaining: quantity - pulled };
  });
  const total = Object.fromEntries(["quantity","pulled","pending","remaining"].map(k => [k, characters.reduce((n,row)=>n+row[k],0)]));
  if (!Object.values(total).every(Number.isSafeInteger)) throw Error("INVALID_CHARACTER_TOTAL");
  return {ok:true,schemaVersion:"cereal.macro.characters.v1",edition,collectionCode:collection,collectionName:"Sandbox Pharaohs",characters,total};
}

export async function readCerealMacroCharacters() {
  const url = process.env.AJINE_CEREAL_REPORT_DATABASE_URL;
  if (!url) throw Error("REPORT_NOT_CONFIGURED");
  const {default:pg} = await import("pg");
  const client = new pg.Client({connectionString:url,connectionTimeoutMillis:5000,statement_timeout:5000});
  try {
    await client.connect();
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const {rows} = await client.query(
      "SELECT release_id::text,edition_code,rarity_tier,lifetime_max_supply,reserved_count,confirmed_count FROM ajine_private.mystery_release_supply WHERE release_id=ANY($1::uuid[]) AND edition_code=$2",
      [sandboxCharacterReleases.map(r=>r.id),edition]
    );
    const report = projectSandboxCharacters(rows);
    await client.query("COMMIT");
    return {...report,asOf:new Date().toISOString()};
  } finally {
    await client.end().catch(()=>{});
  }
}
