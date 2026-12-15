-- Fase 2: guardado del contenido (versión optimista, validación de URLs), registro de
-- subidas, visibilidad de archivos y cierre del acceso directo a Storage.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');

create schema tst;
grant usage on schema tst to public;
create function tst.login(p_uid text, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_uid, 'email', p_email, 'role', 'authenticated')::text, true);
$$;
grant execute on function tst.login(text, text) to public;
create table tst.vals (k text primary key, v text);
grant all on tst.vals to public;
create function tst.get(p_k text) returns uuid language sql as $$ select v::uuid from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;
create function tst.txt(p_k text) returns text language sql as $$ select v from tst.vals where k = p_k $$;
grant execute on function tst.txt(text) to public;

-- ---------- preparación: ana (propietaria) y beto (miembro); carla es ajena ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('ws', public.create_workspace('Editor')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Compartida', 'a0');
insert into tst.vals select 'page', id::text from public.pages where title = 'Compartida';
insert into public.pages (workspace_id, private_owner_id, title, position)
values (tst.get('ws'), '00000000-0000-0000-0000-0000000000a1', 'Diario de Ana', 'a1');
insert into tst.vals select 'private', id::text from public.pages where title = 'Diario de Ana';
insert into tst.vals values ('tok', public.create_invitation(tst.get('ws'), 'beto@example.test', 'member'));
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select public.accept_invitation(tst.txt('tok'));

-- ---------- save_page_content ----------
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select is(public.save_page_content(tst.get('page'), 0,
            '[{"id":"b1","type":"paragraph","props":{},"content":[{"type":"text","text":"Hola mundo","styles":{}}],"children":[]}]',
            'Hola mundo'),
          1::bigint, 'saving with the current version returns the next version');
select is((select plain_text from public.page_contents where page_id = tst.get('page')), 'Hola mundo',
          'plain text is stored');
select is((select updated_by from public.page_contents where page_id = tst.get('page')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'updated_by is the caller');
select ok((select search @@ to_tsquery('simple', 'mundo') from public.page_contents where page_id = tst.get('page')),
          'the search vector follows the plain text');
select throws_ok($$ select public.save_page_content(tst.get('page'), 0, '[]', '') $$,
                 'P0001', 'version_conflict', 'a stale base version is rejected');
select is(public.save_page_content(tst.get('page'), 1, '[]', ''), 2::bigint,
          'the next save uses the returned version');

-- URLs permitidas y rechazadas
select lives_ok($$ select public.save_page_content(tst.get('page'), 2,
  '[{"type":"paragraph","content":[{"type":"link","href":"https://example.com/a","content":[]},
                                   {"type":"link","href":"mailto:hola@example.com","content":[]},
                                   {"type":"link","href":"/w/editor/p/1","content":[]}]},
    {"type":"image","props":{"url":"/api/files/0b7e8f9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b"}},
    {"type":"image","props":{"url":""}}]', '') $$,
  'https, mailto and relative links and own file URLs are accepted');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  '[{"type":"paragraph","content":[{"type":"link","href":"javascript:alert(1)","content":[]}]}]', '') $$,
  'P0001', 'invalid_content', 'javascript: links are rejected');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  '[{"type":"paragraph","content":[{"type":"link","href":" JavaScript:alert(1)","content":[]}]}]', '') $$,
  'P0001', 'invalid_content', 'links with leading spaces are rejected');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  '[{"type":"paragraph","children":[{"type":"paragraph","content":[{"type":"link","href":"//evil.example","content":[]}]}]}]', '') $$,
  'P0001', 'invalid_content', 'protocol-relative links are rejected, also in nested blocks');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  '[{"type":"image","props":{"url":"https://tracker.example/pixel.gif"}}]', '') $$,
  'P0001', 'invalid_content', 'external image URLs are rejected');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  '[{"type":"image","props":{"url":{"evil":true}}}]', '') $$,
  'P0001', 'invalid_content', 'non-string URLs are rejected');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3, '{"type":"paragraph"}', '') $$,
  'P0001', 'invalid_content', 'content must be an array');
select throws_ok($$ select public.save_page_content(tst.get('page'), 3,
  jsonb_build_array(repeat('a', 2100000)), '') $$,
  'P0001', 'content_too_large', 'content over 2 MB is rejected');
select is((select version from public.page_contents where page_id = tst.get('page')), 3::bigint,
          'rejected saves do not change the version');

-- permisos
select throws_ok($$ update public.page_contents set blocks = '[]' where page_id = tst.get('page') $$,
                 '42501', null, 'the client can no longer update page_contents directly');
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select is(public.save_page_content(tst.get('page'), 3, '[]', ''), 4::bigint, 'members can save workspace pages');
select throws_ok($$ select public.save_page_content(tst.get('private'), 0, '[]', '') $$,
                 'P0001', 'page_not_found', 'members cannot save other members'' private pages');
select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select throws_ok($$ select public.save_page_content(tst.get('page'), 4, '[]', '') $$,
                 'P0001', 'page_not_found', 'non-members cannot save');
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
update public.pages set archived_at = now(), archived_by = '00000000-0000-0000-0000-0000000000a1'
 where id = tst.get('page');
select throws_ok($$ select public.save_page_content(tst.get('page'), 4, '[]', '') $$,
                 'P0001', 'page_archived', 'archived pages are read-only');
update public.pages set archived_at = null, archived_by = null where id = tst.get('page');

-- ---------- portadas ----------
select throws_ok($$ update public.pages set cover_url = 'https://tracker.example/c.png' where id = tst.get('page') $$,
                 '23514', null, 'external cover URLs are rejected');
select lives_ok($$ update public.pages set cover_url = 'preset:aurora' where id = tst.get('page') $$,
                'preset covers are accepted');
select lives_ok($$ update public.pages set cover_url = '/api/files/0b7e8f9a-1c2d-4e5f-8a9b-0c1d2e3f4a5b' where id = tst.get('page') $$,
                'own file covers are accepted');

-- ---------- create_file_upload ----------
insert into tst.vals select 'f_page', file_id::text from public.create_file_upload(tst.get('page'), 'Mi foto (1).PNG', 'image/png', 1024);
select is((select object_path from public.files where id = tst.get('f_page')),
          tst.txt('ws') || '/' || tst.txt('f_page') || '/mi-foto-1-.png',
          'the object path is {workspace}/{file}/{safe name}');
select is((select uploaded_at from public.files where id = tst.get('f_page')), null,
          'new uploads are pending');
select is((select uploaded_by from public.files where id = tst.get('f_page')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'uploaded_by is the caller');
select ok((select object_path !~ '\.\.' and object_path ~ '/env$'
             from public.create_file_upload(tst.get('page'), '../../.env', 'image/png', 10)),
          'path traversal characters are stripped from the name');
select ok((select object_path ~ '/archivo$'
             from public.create_file_upload(tst.get('page'), '¿?', 'image/png', 10)),
          'an empty safe name falls back to "archivo"');
insert into tst.vals select 'f_private', file_id::text from public.create_file_upload(tst.get('private'), 'diario.jpg', 'image/jpeg', 2048);
select throws_ok($$ select * from public.create_file_upload(tst.get('page'), 'x.svg', 'image/svg+xml', 10) $$,
                 'P0001', 'file_type_not_allowed', 'SVG (scriptable) is not allowed');
select throws_ok($$ select * from public.create_file_upload(tst.get('page'), 'x.html', 'text/html', 10) $$,
                 'P0001', 'file_type_not_allowed', 'non-image types are not allowed');
select throws_ok($$ select * from public.create_file_upload(tst.get('page'), 'x.png', 'image/png', 0) $$,
                 'P0001', 'invalid_file', 'empty files are rejected');
select throws_ok($$ select * from public.create_file_upload(tst.get('page'), 'x.png', 'image/png', 6 * 1024 * 1024) $$,
                 'P0001', 'plan_limit_file_size', 'the Free plan limit (5 MB) applies');
select throws_ok($$ insert into public.files (workspace_id, object_path, mime_type, size_bytes, uploaded_by)
                    values (tst.get('ws'), 'x/y/z', 'image/png', 1, '00000000-0000-0000-0000-0000000000a1') $$,
                 '42501', null, 'the client cannot insert files directly');

-- visibilidad de archivos
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select is((select count(*)::int from public.files where id = tst.get('f_page')), 1,
          'members see files of workspace pages');
select is((select count(*)::int from public.files where id = tst.get('f_private')), 0,
          'members do not see files of other members'' private pages');
select throws_ok($$ select * from public.create_file_upload(tst.get('private'), 'x.png', 'image/png', 10) $$,
                 'P0001', 'page_not_found', 'members cannot upload to other members'' private pages');
select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select is((select count(*)::int from public.files), 0, 'non-members see no files');
select throws_ok($$ select * from public.create_file_upload(tst.get('page'), 'x.png', 'image/png', 10) $$,
                 'P0001', 'page_not_found', 'non-members cannot upload');

-- ---------- Storage y privilegios ----------
reset role;
select is((select count(*)::int from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and policyname like 'storage\_%'), 0,
          'no client policies remain on storage.objects');
select is((select allowed_mime_types from storage.buckets where id = 'workspace-files'),
          array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif'],
          'the bucket only accepts the allowed image types');
select ok(not has_function_privilege('anon', 'public.save_page_content(uuid, bigint, jsonb, text)', 'execute'),
          'anon cannot execute save_page_content');
select ok(not has_function_privilege('anon', 'public.create_file_upload(uuid, text, text, bigint)', 'execute'),
          'anon cannot execute create_file_upload');
select ok(has_function_privilege('authenticated', 'public.create_file_upload(uuid, text, text, bigint)', 'execute'),
          'authenticated can execute create_file_upload');
select ok(not has_column_privilege('authenticated', 'public.page_contents', 'blocks', 'update'),
          'authenticated has no UPDATE on page_contents.blocks');

select * from finish();
rollback;
