// Step 0 connection contract only. No HTTP calls, database writes, reservations or printing.
const text = v => typeof v === "string" && v.trim().length > 0;
const positiveInt = v => Number.isSafeInteger(v) && v > 0;
const collectionCode = "SANDBOX-PHARAOHS";

export function buildDilutionCommonRequest({requestId, quantity}) {
  if (!text(requestId) || !positiveInt(quantity)) throw Error("INVALID_DILUTION_COMMON_REQUEST");
  return Object.freeze({
    schemaVersion: "dilution.macro.common-request.v1",
    requestId,
    sourceCollectionCode: "STREET-PHARAOHS",
    requestedRarity: "Common",
    requestedQuantity: quantity,
    destinationCollectionCode: collectionCode,
    execute: false
  });
}

// Macro must answer with exactly the requested number of source Common units.
export function validateMacroCommonResponse(request, response) {
  if (!request || request.schemaVersion !== "dilution.macro.common-request.v1" ||
      request.execute !== false || !response ||
      response.schemaVersion !== "macro.dilution.common-response.v1" ||
      response.requestId !== request.requestId ||
      response.sourceCollectionCode !== request.sourceCollectionCode ||
      response.rarity !== "Common" ||
      response.quantity !== request.requestedQuantity ||
      !Array.isArray(response.cards) || response.cards.length !== request.requestedQuantity)
    throw Error("MACRO_COMMON_RESPONSE_MISMATCH");
  const ids = new Set();
  for (const card of response.cards) {
    if (!text(card?.sourceCardId) || !text(card?.sourceSerial) ||
        card.collectionCode !== request.sourceCollectionCode ||
        card.rarity !== "Common" || ids.has(card.sourceCardId))
      throw Error("MACRO_COMMON_CARD_INVALID");
    ids.add(card.sourceCardId);
  }
  return Object.freeze({
    schemaVersion: "dilution.receipt.v1",
    requestId: request.requestId,
    sourceCollectionCode: request.sourceCollectionCode,
    quantityReceived: response.cards.length,
    receivedRarity: "Common",
    receivedCardRefs: response.cards.map(c => Object.freeze({
      sourceCardId: c.sourceCardId,
      sourceSerial: c.sourceSerial
    })),
    execute: false
  });
}

// Dilution returns exactly X reformatted units. Macro intake classification remains Common;
// Collection 2 rarity and serial metadata are retained as separate asset attributes.
export function buildDilutionMacroReturn({receipt, cards}) {
  if (!receipt || receipt.schemaVersion !== "dilution.receipt.v1" ||
      receipt.execute !== false || !Array.isArray(cards) ||
      cards.length !== receipt.quantityReceived)
    throw Error("DILUTION_RETURN_QUANTITY_MISMATCH");
  const sourceIds = new Set(receipt.receivedCardRefs.map(c => c.sourceCardId));
  const returnedSourceIds = new Set();
  for (const card of cards) {
    if (!text(card?.sourceCardId) || !text(card?.collection2Serial) ||
        !text(card?.characterCode) || !text(card?.collectionRarity) ||
        card.collectionCode !== collectionCode ||
        card.macroIntakeRarity !== "Common" ||
        !sourceIds.has(card.sourceCardId) || returnedSourceIds.has(card.sourceCardId))
      throw Error("DILUTION_RETURN_CARD_INVALID");
    returnedSourceIds.add(card.sourceCardId);
  }
  if (returnedSourceIds.size !== sourceIds.size) throw Error("DILUTION_RETURN_CARD_SET_MISMATCH");
  return Object.freeze({
    schemaVersion: "dilution.macro.common-return.v1",
    requestId: receipt.requestId,
    collectionCode: collectionCode,
    quantity: cards.length,
    macroIntakeRarity: "Common",
    cards: cards.map(c => Object.freeze({
      sourceCardId: c.sourceCardId,
      collection2Serial: c.collection2Serial,
      characterCode: c.characterCode,
      collectionRarity: c.collectionRarity,
      macroIntakeRarity: "Common"
    })),
    randomPrintMode: "NORMAL_MACRO_RANDOM",
    execute: false
  });
}

export function validateMacroReturnAck(returnEnvelope, ack) {
  if (!returnEnvelope || returnEnvelope.execute !== false || !ack ||
      ack.schemaVersion !== "macro.dilution.return-ack.v1" ||
      ack.requestId !== returnEnvelope.requestId ||
      ack.acceptedQuantity !== returnEnvelope.quantity ||
      ack.intakeRarity !== "Common" ||
      ack.collectionCode !== collectionCode ||
      ack.randomPrintMode !== "NORMAL_MACRO_RANDOM" ||
      ack.accepted !== false || ack.printAuthorized !== false)
    throw Error("MACRO_RETURN_ACK_MISMATCH");
  return Object.freeze({verified: true, quantity: ack.acceptedQuantity, execute: false});
}
