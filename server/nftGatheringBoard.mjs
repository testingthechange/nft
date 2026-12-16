/*
 * AJINE NFT Gathering Board — read-only contract, version 1.
 *
 * This board is a projection of independently owned data, not a database,
 * printer, minting service, validator of payment, or delivery queue.
 * It never changes the frozen mock registration intake.
 */
const slot = (source, destination, value = null) => Object.freeze({
  value: value === "" || value === undefined ? null : value,
  source,
  destination,
  status: value === null || value === "" || value === undefined ? "not_connected" : "ready",
});
const group = fields => Object.freeze(fields);
const REGISTRATION = "thirdparty.verified-registration";
const RARITY = "nft.album-rarity-printer";
const MACRO = "nft.macro-confirmed-assignment";
const POLYGON = "polygon.verified-readback";
const STAMP = "nft.album-cover-stamp-printer";
const ASSEMBLY = "nft.album-assembly";
const RETURN = "nft.verified-return-json";
const BURN = "future.pipeline-2";

export const NFT_GATHERING_BOARD_GROUPS = Object.freeze([
  "registration", "customer", "albumRarity", "macroMystery", "polygon", "provenance",
  "albumArtwork", "albumCoverStamps", "returnToThirdParty", "exportRequest", "futureBurnJingleCards",
]);

export function buildNftGatheringBoard({ verifiedRegistration = null, mockRegistration = null, verifiedPolygon = null, verifiedExport = null, verifiedAlbumArtwork = null, verifiedMacroAssignment = null } = {}) {
  // A test-only preview MUST NOT be presented as a confirmed customer registration.
  // Actual authorization/payment checks belong to the trusted registration service.
  const verified = verifiedRegistration?.verified === true;
  // Mock values can be projected only by the receiver after its exact-fixture
  // inspection. They are never ownership evidence or database records.
  const mock = !verified && mockRegistration?.accepted === true;
  const r = verified ? verifiedRegistration.record ?? {} : mock ? mockRegistration.record ?? {} : {};
  const edition=verified?verifiedRegistration.microEdition:null;
  if(edition&&(!Number.isSafeInteger(edition.editionNumber)||edition.editionNumber<1||!Number.isSafeInteger(edition.quantity)||edition.quantity<1||!Number.isSafeInteger(edition.copyNumber)||r.album_copy_number!=='COPY-BETA-'+edition.copyNumber))throw Error('GATHERING_EDITION_MISMATCH');
  const registrationSource = mock ? "thirdparty.mock-registration-json" : REGISTRATION;
  const registrationSlot = (value) => {
    const entry = slot(registrationSource, "nft.Abum_Registration", value);
    return mock && entry.status === "ready"
      ? Object.freeze({ ...entry, status: "mock_preview" }) : entry;
  };
  const registration = group({
    registrationId: registrationSlot(r.registration_id),
    albumId: registrationSlot(r.album_id),
    copyNumber: registrationSlot(r.album_copy_number),
    registeredOwnerId: registrationSlot(r.registered_owner_id),
    purchaseTransactionId: registrationSlot(r.purchase_transaction_id),
    registrationDate: registrationSlot(r.registration_date),
  });
  // Only project a trusted server-side readback bound to this exact registration.
  const p = verifiedPolygon;
  const polygonReady = verified && p?.verified === true && p.chainId === 80002 &&
    [r.registration_id,r.album_id,r.album_copy_number].every(v => typeof v === 'string' && v.trim()) &&
    p.registrationId === r.registration_id && p.albumId === r.album_id && p.copyNumber === r.album_copy_number &&
    /^0x[0-9a-fA-F]{40}$/.test(p.contractAddress ?? '') &&
    /^0x[0-9a-fA-F]{40}$/.test(p.verifiedWallet ?? '') &&
    /^0x[0-9a-fA-F]{64}$/.test(p.transactionHash ?? '') &&
    typeof p.tokenId === 'string' && /^[1-9][0-9]*$/.test(p.tokenId);
  if (p != null && !polygonReady) throw new Error('Invalid or mismatched Polygon readback');
  const a = verifiedAlbumArtwork;
  if(a!=null && (!verified || a.albumId!==r.album_id || !a.manifestId || !Array.isArray(a.tracks) || !a.tracks.length || a.tracks.some(t=>t.version!=='album'||!Number.isSafeInteger(t.durationSeconds)||t.durationSeconds<=0))) throw Error('Invalid album artwork projection');
  const artworkSlot=value=>slot("thirdparty.published-manifest","nft.album-back-generator",a?value:null);
  const polygonValue = key => polygonReady ? p[key] : null;
  // Macro data can only be projected after authoritative inventory confirmation.
  // This does not draw a card, reserve inventory, mint or authorize delivery.
  const m = verifiedMacroAssignment;
  const macroReady = m?.confirmed === true && verified &&
    [r.registration_id,r.album_id,r.album_copy_number].every(v=>typeof v==='string'&&v.trim()) &&
    m.registrationId === r.registration_id && m.albumId === r.album_id &&
    m.copyNumber === r.album_copy_number &&
    ['assignmentRef','releaseId','characterCode','rarityTier','frontArtwork','backArtwork']
      .every(k=>typeof m[k]==='string'&&m[k].trim());
  if(m != null && !macroReady) throw Error('INVALID_CONFIRMED_MACRO_ASSIGNMENT');
  const macroSlot = key => slot(MACRO,'nft.product-assembly+thirdparty.myCollection',macroReady?m[key]:null);

  return Object.freeze({
    version: "ajine-nft-gathering-board-v1",
    mode: mock ? "mock_preview" : verified ? "verified_projection" : "not_connected",
    stored: false,
    minted: false,
    identity: group({
      registrationId: registration.registrationId.value,
      albumId: registration.albumId.value,
      copyNumber: registration.copyNumber.value,
    }),
    groups: Object.freeze({
      registration,
      customer: group({
        clerkUserId: slot(REGISTRATION, "nft.Owners_Accounts", verified ? r.customer?.clerk_user_id : null),
        clerkIssuer: slot(REGISTRATION, "nft.Owners_Accounts", verified ? r.customer?.clerk_issuer : null),
        registeredEmail: slot(REGISTRATION, "nft.Owners_Accounts.encrypted", verified ? r.customer?.registered_email : null),
        registeredName: slot(REGISTRATION, "nft.Owners_Accounts.encrypted", verified ? r.customer?.registered_name : null),
      }),
      albumRarity: group({
        character: slot(RARITY, "nft.album-assembly+thirdparty.myCollection"),
        tier: slot(RARITY, "nft.album-assembly+thirdparty.myCollection"),
        stampUrl: slot(RARITY, "nft.album-cover-stamps+thirdparty.myCollection"),
        editionNumber: slot(edition?"nft.Edition_Micro":RARITY, "nft.album-assembly+thirdparty.myCollection",edition?.editionNumber),
        editionLimit: slot(edition?"nft.Edition_Micro":RARITY, "nft.album-assembly+thirdparty.myCollection",edition?.quantity),
        assignmentId: slot(RARITY, "nft.album-rarity-record"),
      }),
      macroMystery: group({
        assignmentRef: macroSlot('assignmentRef'),
        releaseId: macroSlot('releaseId'),
        characterCode: macroSlot('characterCode'),
        rarityTier: macroSlot('rarityTier'),
        frontArtwork: macroSlot('frontArtwork'),
        backArtwork: macroSlot('backArtwork'),
      }),
      polygon: group({
        network: slot(POLYGON, "nft.NFT_Registry+thirdparty.myCollection", polygonReady ? "polygon-amoy" : null),
        contractAddress: slot(POLYGON, "nft.NFT_Registry+thirdparty.myCollection", polygonValue("contractAddress")),
        tokenId: slot(POLYGON, "nft.NFT_Registry+thirdparty.myCollection", polygonValue("tokenId")),
        mintTransactionHash: slot(POLYGON, "nft.NFT_Registry+thirdparty.myCollection", polygonValue("transactionHash")),
        verifiedWallet: slot(POLYGON, "nft.NFT_Registry", polygonValue("verifiedWallet")),
      }),
      provenance: group({
        proofOfOwnership: slot(POLYGON, "thirdparty.myCollection"),
        ownershipHistoryReference: slot(POLYGON, "thirdparty.myCollection"),
        verificationStatus: slot(POLYGON, "nft.provenance+thirdparty.myCollection"),
      }),
      albumArtwork: group({
        manifestId: artworkSlot(a?.manifestId),
        albumTitle: artworkSlot(a?.title),
        artist: artworkSlot(a?.artist),
        releaseDate: artworkSlot(a?.releaseDate),
        albumPlaylist: artworkSlot(a?.tracks),
        totalDurationSeconds: artworkSlot(a?.tracks.reduce((sum,t)=>sum+t.durationSeconds,0)),
        originalCoverUrl: slot("thirdparty.published-album", "nft.album-assembly"),
        releaseYear: slot("thirdparty.published-album", "nft.album-assembly+thirdparty.myCollection"),
        assembledMetadataUri: slot(ASSEMBLY, "nft.NFT_Registry+thirdparty.myCollection"),
      }),
      // Deferred stamping: preserve original cover without modification.
      albumCoverStamps: group({
        smartBridgeSealUrl: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
        provenanceSealUrl: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
        rarityStampUrl: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
        stampedCoverUrl: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
        stampVersion: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
        stampStatus: slot(STAMP, "thirdparty.myCollection.albumCoverStamps"),
      }),
      returnToThirdParty: group({
        registrationId: slot(RETURN, "thirdparty.myCollection.nftReturn"),
        albumId: slot(RETURN, "thirdparty.myCollection.nftReturn"),
        copyNumber: slot(RETURN, "thirdparty.myCollection.nftReturn"),
        payloadVersion: slot(RETURN, "thirdparty.myCollection.nftReturn"),
        verifiedResultReference: slot(RETURN, "thirdparty.myCollection.nftReturn"),
        deliveryStatus: slot("nft.outbound-delivery", "thirdparty.myCollection.nftReturn"),
      }),
      // Intentionally separate from the album rarity printer and its database.
      // No card engine, burn, Jingle release or Swag delivery is activated.
      exportRequest: group({
        requestId: slot("thirdparty.verified-export", "nft.export-registry", verifiedExport?.request_id),
        registrationId: slot("thirdparty.verified-export", "nft.export-registry", verifiedExport?.registration_id),
        copyNumber: slot("thirdparty.verified-export", "nft.export-registry", verifiedExport?.copy_number),
        tokenId: slot("thirdparty.verified-export", "nft.export-registry", verifiedExport?.token_id),
      }),
      futureBurnJingleCards: group({
        burnProofReference: slot(BURN, "nft.future-burn-registry"),
        cardRarityAssignment: slot("future.card-rarity-printer", "nft.future-card-rarity-database"),
        jingleReleaseReference: slot(BURN, "thirdparty.swag"),
      }),
    }),
  });
}
