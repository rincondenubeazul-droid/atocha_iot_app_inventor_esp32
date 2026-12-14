-- Papelera (restaurar, listar, borrar, purga), búsqueda por título y alta de perfiles.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test',
   '{"full_name": "  Ana Pérez  ", "locale": "es", "terms_version": "2026-12", "privacy_version": "2026-12"}'),
  ('00000000-0000-0000-0000-0000000000e5', 'eva@example.test', '{"avatar_url": "javascript:alert(1)"}');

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

-- ---------- perfiles y aceptación legal en el alta ----------
select is((select display_name from public.profiles where email = 'ana@example.test'), 'Ana Pérez',
          'profile display name from sign-up metadata (trimmed)');
select is((select count(*)::int from public.legal_acceptances where user_id = '00000000-0000-0000-0000-0000000000a1'), 2,
          'terms and privacy acceptance recorded at sign-up');
select is((select avatar_url from public.profiles where email = 'eva@example.test'), null,
          'non-https avatar URLs are ignored');
update auth.users set email = 'ana.nueva@example.test' where id = '00000000-0000-0000-0000-0000000000a1';
select is((select email::text from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
          'ana.nueva@example.test', 'profile email follows auth email changes');

-- ---------- árbol: Raíz > Hijo > Nieto, y Otra ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana.nueva@example.test');
insert into tst.vals values ('ws', public.create_workspace('Trabajo')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Reunión de equipo', 'a0') returning id::text;
insert into tst.vals select 'root', id::text from public.pages where title = 'Reunión de equipo';
insert into public.pages (workspace_id, parent_id, title, position) values (tst.get('ws'), tst.get('root'), 'Hijo', 'a0');
insert into tst.vals select 'child', id::text from public.pages where title = 'Hijo';
insert into public.pages (workspace_id, parent_id, title, position) values (tst.get('ws'), tst.get('child'), 'Nieto 100%', 'a0');
insert into tst.vals select 'grandchild', id::text from public.pages where title = 'Nieto 100%';
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Otra página', 'a1');

-- ---------- búsqueda ----------
select set_eq($$ select title from public.search_pages(tst.get('ws'), 'REUNION') $$, array['Reunión de equipo'],
              'search ignores accents and case');
select set_eq($$ select title from public.search_pages(tst.get('ws'), '100%') $$, array['Nieto 100%'],
              'LIKE wildcards are matched literally');
select is((select count(*)::int from public.search_pages(tst.get('ws'), '%')), 1, 'a bare % is not a wildcard');
select is((select count(*)::int from public.search_pages(tst.get('ws'), '')), 4, 'empty query lists recent pages');
select is((select count(*)::int from public.search_pages(tst.get('ws'), 'o', 2)), 2, 'limit is applied');

select tst.login('00000000-0000-0000-0000-0000000000e5', 'eva@example.test');
select is((select count(*)::int from public.search_pages(tst.get('ws'), '')), 0, 'outsiders find nothing');

-- ---------- papelera ----------
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana.nueva@example.test');
-- el nieto se archiva antes, por separado
update public.pages set archived_at = now() - interval '1 hour', archived_by = auth.uid() where id = tst.get('grandchild');
update public.pages set archived_at = now(), archived_by = auth.uid() where id = tst.get('root');
select set_eq($$ select title from public.list_trash(tst.get('ws')) $$, array['Reunión de equipo', 'Nieto 100%'],
              'trash lists the root of each archived subtree');
select is((select count(*)::int from public.search_pages(tst.get('ws'), '')), 1, 'archived pages are not searchable');

select lives_ok($$ select public.restore_page(tst.get('root')) $$, 'restore a subtree');
select is((select archived_at from public.pages where id = tst.get('child')), null,
          'children archived together are restored');
select isnt((select archived_at from public.pages where id = tst.get('grandchild')), null,
            'pages archived separately stay in the trash');

-- restaurar un hijo cuyo padre sigue en la papelera lo lleva a la raíz
update public.pages set archived_at = now(), archived_by = auth.uid() where id = tst.get('root');
select lives_ok($$ select public.restore_page(tst.get('child')) $$, 'restore a child of an archived page');
select is((select parent_id from public.pages where id = tst.get('child')), null, 'it moves to the root');
select is((select path from public.pages where id = tst.get('child')), array[tst.get('child')], 'with a fresh path');

-- borrado definitivo: solo desde la papelera
delete from public.pages where id = tst.get('child');
select is((select count(*)::int from public.pages where id = tst.get('child')), 1,
          'pages outside the trash cannot be deleted');
delete from public.pages where id = tst.get('root');
select is((select count(*)::int from public.pages where id = tst.get('root')), 0, 'archived pages can be deleted');

-- ---------- purga a los 30 días ----------
select throws_ok($$ select private.purge_trash() $$, '42501', null, 'clients cannot run the purge');
reset role;
update public.pages set archived_at = now() - interval '31 days' where id = tst.get('grandchild');
insert into public.pages (workspace_id, title, position, archived_at)
values (tst.get('ws'), 'Reciente', 'a5', now() - interval '2 days');
select is(private.purge_trash(), 1, 'purge deletes pages archived more than 30 days ago');
select is((select count(*)::int from public.pages where title = 'Reciente'), 1, 'recent trash is kept');
select is((select count(*)::int from cron.job where jobname in ('purge-trash', 'purge-expired-invitations')), 2,
          'purge jobs are scheduled');

select * from finish();
rollback;
