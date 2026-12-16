// Legacy quantity-only injection is retired. Keep a fail-closed compatibility
// surface so any older callers receive an explicit error, never a second path.
function retired(){throw Error('LEGACY_MACRO_SCHEDULED_DILUTION_RETIRED');}
export async function readDueMacroInjections(){return retired();}
export async function executeScheduledInjection(){return retired();}
export function startMacroScheduledInjection(){return retired();}
