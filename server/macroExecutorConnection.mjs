import pg from 'pg';
export async function connectMacroExecutor(){
 const url=process.env.AJINE_MACRO_EXECUTOR_DATABASE_URL;
 if(!url)throw Error('MACRO_EXECUTOR_URL_REQUIRED');
 const client=new pg.Client({connectionString:url,connectionTimeoutMillis:10000});
 try{
 await client.connect();
 const {rows:[r]}=await client.query(`SELECT current_database()='ajine_nft_postgres' AND current_user='macro_prod_executor' AND session_user=current_user AS identity,
 has_function_privilege(current_user,'ajine_private.execute_approved_macro_batch(uuid,uuid,text,jsonb,text)','EXECUTE') AS execute,
 NOT has_any_column_privilege(current_user,'ajine_private.macro_allocation_approvals','INSERT') AS approval_blocked,
 NOT has_function_privilege(current_user,'ajine_private.inject_macro_batch(uuid,uuid,text,jsonb)','EXECUTE') AS bypass_blocked,
 NOT has_any_column_privilege(current_user,'ajine_private.mystery_release_supply','UPDATE') AS update_blocked,
 has_table_privilege(current_user,'ajine_private.mystery_release_supply','SELECT') AS read_allowed,
 NOT pg_has_role(current_user,'ajine_nft_postgres_user','MEMBER') AS owner_blocked,
 NOT pg_has_role(current_user,'macro_prod_approver','MEMBER') AS approver_blocked,
 NOT has_schema_privilege(current_user,'ajine_private','CREATE') AS schema_protected,
 EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND NOT rolsuper AND NOT rolcreaterole AND NOT rolcreatedb AND NOT rolbypassrls) AS restricted`);
 if(!r||Object.values(r).some(v=>v!==true))throw Error('MACRO_EXECUTOR_PERMISSION_CHECK_FAILED');
 return client;
 }catch(e){await client.end().catch(()=>{});throw Error('MACRO_EXECUTOR_CONNECTION_OR_PERMISSION_FAILED');}
}
