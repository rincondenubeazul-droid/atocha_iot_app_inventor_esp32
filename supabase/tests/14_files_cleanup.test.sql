-- Fase 7: limpieza programada de archivos sin usar.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}');

create schema tst;
grant usage on schema tst to public;
create table tst.vals (k text primary key, v text);
grant all on tst.vals to public;
create function tst.get(p_k text) returns uuid language sql as $$ select v::uuid from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;

set local role authenticated;
select set_config('request.jwt.claims',
                  '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
insert into tst.vals values ('ws', public.create_workspace('Fotos')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Viaje', 'a0');
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Portada', 'a1');
insert into tst.vals select 'page', id::text from public.pages where title = 'Viaje';
insert into tst.vals select 'cover_page', id::text from public.pages where title = 'Portada';
reset role;

-- f_used: en el contenido; f_cover: portada; f_removed: ya no se usa; f_recent: sin usar pero
-- reciente; f_pending: subida sin confirmar antigua; f_pending_new: sin confirmar reciente.
insert into tst.vals values
  ('f_used', gen_random_uuid()::text), ('f_cover', gen_random_uuid()::text),
  ('f_removed', gen_random_uuid()::text), ('f_recent', gen_random_uuid()::text),
  ('f_pending', gen_random_uuid()::text), ('f_pending_new', gen_random_uuid()::text);
insert into public.files (id, workspace_id, page_id, object_path, mime_type, size_bytes, uploaded_at, created_at)
select tst.get(k), tst.get('ws'), tst.get('page'), tst.get('ws') || '/' || k || '/a.png', 'image/png', 10,
       case when k like 'f_pending%' then null else now() - interval '30 days' end,
       case when k in ('f_recent', 'f_pending_new') then now() else now() - interval '30 days' end
  from (values ('f_used'), ('f_cover'), ('f_removed'), ('f_recent'), ('f_pending'), ('f_pending_new')) v (k);

update public.page_contents
   set blocks = jsonb_build_array(jsonb_build_object(
         'id', 'b1', 'type', 'image',
         'props', jsonb_build_object('url', '/api/files/' || tst.get('f_used')),
         'content', '[]'::jsonb, 'children', '[]'::jsonb))
 where page_id = tst.get('page');
update public.pages set cover_url = '/api/files/' || tst.get('f_cover') where id = tst.get('cover_page');

-- Objetos del bucket: uno con fila (no se toca), uno huérfano antiguo y uno huérfano reciente.
insert into storage.objects (bucket_id, name, created_at) values
  ('workspace-files', tst.get('ws') || '/f_used/a.png', now() - interval '30 days'),
  ('workspace-files', tst.get('ws') || '/orphan/old.png', now() - interval '30 days'),
  ('workspace-files', tst.get('ws') || '/orphan/new.png', now());

select ok(not has_function_privilege('authenticated', 'public.cleanup_orphan_files(integer)', 'execute'),
          'signed-in users cannot call it');
select ok(not has_function_privilege('anon', 'public.cleanup_orphan_files(integer)', 'execute'),
          'anonymous visitors cannot call it');
select ok(has_function_privilege('service_role', 'public.cleanup_orphan_files(integer)', 'execute'),
          'the scheduled job (secret key) can call it');

create temporary table cleaned as select * from public.cleanup_orphan_files(100);

select set_eq(
  $$ select object_path from cleaned $$,
  $$ select tst.get('ws') || p from (values ('/f_removed/a.png'), ('/f_pending/a.png'),
                                           ('/orphan/old.png')) v (p) $$,
  'returns the unused files, the old unconfirmed upload and the old orphan object');

select set_eq(
  $$ select id from public.files where workspace_id = tst.get('ws') $$,
  $$ select tst.get(k) from (values ('f_used'), ('f_cover'), ('f_recent'), ('f_pending_new')) v (k) $$,
  'keeps files in use (content or cover) and recent ones');

-- Un archivo de una página en la papelera se conserva (se puede restaurar).
update public.pages set archived_at = now() where id = tst.get('page');
select is((select count(*)::int from public.cleanup_orphan_files(100)
            where object_path like '%/f_used/%'), 0, 'images of trashed pages are kept');

-- Al purgar la página, su contenido desaparece y el archivo pasa a estar sin usar.
delete from public.pages where id = tst.get('page');
select is((select count(*)::int from public.cleanup_orphan_files(100)
            where object_path like '%/f_used/%'), 1, 'images of purged pages are cleaned');

select is((select count(*)::int from public.cleanup_orphan_files(1)), 1, 'p_limit caps each batch');

select * from finish();
rollback;
