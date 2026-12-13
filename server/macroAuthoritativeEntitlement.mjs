import {createMacroAwardOutcomeReader} from './macroAwardOutcomeRead.mjs';
import {createMacroEntitlementGate} from './macroGeneratorEntitlementGate.mjs';

// Internal read-only entry points. No reservation or award creation.
export function createMacroAuthoritativeEntitlement(options={}){
 const check=createMacroEntitlementGate({readOutcome:createMacroAwardOutcomeReader(options)});
 return Object.freeze({
  originalMystery:registrationId=>check({registrationId,source:'original_mystery'}),
  secondChance:registrationId=>check({registrationId,source:'second_chance'})
 });
}
