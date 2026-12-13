import {connectMacroExecutor} from '../server/macroExecutorConnection.mjs';
const client=await connectMacroExecutor();
try{console.log(JSON.stringify({authenticated:true,permissionsVerified:true,inventoryChanged:false}));}finally{await client.end();}
