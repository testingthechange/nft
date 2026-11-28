// Structural foundation only. Caller must authorize registry release.
export const JINGLE_RULES_BOARD = Object.freeze([]);
export function processJingleIntake({jingleIds, recipientId}) {
  if (typeof recipientId !== 'string' || !recipientId.trim()) throw new Error('JINGLE_RECIPIENT_REQUIRED');
  if (!Array.isArray(jingleIds) || jingleIds.length !== 5 || new Set(jingleIds).size !== 5 || !jingleIds.every(id => typeof id === 'string' && /^AJINE-JINGLE-[A-F0-9]{64}$/.test(id))) throw new Error('JINGLE_INTAKE_INVALID');
  const intake = Object.freeze(jingleIds.map(jingleId => Object.freeze({jingleId})));
  const processed = Object.freeze({schemaVersion:1, recipientId, jingles:intake, processingStatus:'processed'});
  return Object.freeze({
    directus: Object.freeze({destination:'jingle_registry', ...processed}),
    pipeline2: Object.freeze({destination:'swag', ...processed})
  });
}
