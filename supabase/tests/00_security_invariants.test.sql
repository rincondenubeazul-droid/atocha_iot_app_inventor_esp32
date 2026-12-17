-- Invariantes de seguridad del esquema: fallan si una migración futura olvida RLS,
-- usa auth.uid() sin envolver o expone algo a `anon` sin querer.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
$$, 'every table in public has RLS enabled');

select is_empty($$
  select tablename || '.' || policyname from pg_policies
   where schemaname in ('public', 'storage', 'realtime')
     and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ '(?<!SELECT )auth\.(uid|jwt)\(\)'
$$, 'policies wrap auth.uid()/auth.jwt() in a sub-select');

select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not coalesce(p.proconfig, '{}') @> array['search_path=""']
$$, 'security definer functions pin an empty search_path');

select set_eq($$
  select p.proname::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute')
$$, array['get_shared_page', 'report_content'],
  'anon can only execute get_shared_page and report_content (published pages)');

select set_eq($$
  select distinct table_name::text from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'
$$, array['plan_limits'], 'anon can only read plan_limits');

select is_empty($$
  select n.nspname || '.' || p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private'
     and p.proname in ('page_access_for_user', 'reserve_ai_credits', 'purge_trash', 'purge_expired_invitations')
     and has_function_privilege('authenticated', p.oid, 'execute')
$$, 'server-only helpers are not executable by authenticated');

select is_empty($$
  select column_name::text from information_schema.column_privileges
   where grantee = 'authenticated' and table_schema = 'public' and table_name = 'pages'
     and privilege_type in ('INSERT', 'UPDATE')
     and column_name in ('path', 'database_id', 'created_by', 'last_edited_by', 'created_at', 'updated_at')
$$, 'system columns of pages are not writable by clients');

select is_empty($$
  select privilege_type::text from information_schema.role_table_grants
   where grantee = 'authenticated' and table_schema = 'public'
     and table_name in ('workspace_members', 'subscriptions', 'billing_customers', 'usage_counters', 'audit_log')
     and privilege_type in ('INSERT', 'UPDATE', 'DELETE')
$$, 'RPC-managed tables are read-only for clients');

select ok((select not public from storage.buckets where id = 'workspace-files'), 'file bucket is private');

select * from finish();
rollback;
