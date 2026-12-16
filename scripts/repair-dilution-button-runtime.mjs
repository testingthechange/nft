import {repairDilutionButtonRuntime} from '../server/repairDilutionButtonRuntime.mjs';
const apply=process.argv.includes('--apply');
if(process.argv.slice(2).some(v=>v!=='--apply')||(apply&&process.env.AJINE_CONFIRM_DILUTION_BUTTON_RUNTIME!=='YES'))throw Error('DILUTION_BUTTON_RUNTIME_CONFIRMATION_REQUIRED');
const token=process.env.AJINE_DIRECTUS_TOKEN||process.env.DIRECTUS_TOKEN;
console.log(JSON.stringify(await repairDilutionButtonRuntime({token,apply})));
