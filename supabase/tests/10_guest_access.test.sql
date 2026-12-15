-- Fase 4: nivel de acceso propio (my_page_access) y páginas compartidas conmigo
-- (list_shared_with_me) para la ruta de invitados.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test', '{"full_name": "Beto"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla@example.test', '{"full_name": "Carla"}');

create schema tst;
grant usage on schema tst to public;
create function tst.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
grant execute on function tst.login(text) to public;
create table tst.vals (k text primary key, v text);
grant all on tst.vals to public;
create function tst.get(p_k text) returns uuid language sql as $$ select v::uuid from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;

-- ana: propietaria de «Equipo» con Raíz > Hija y Otra; beto es invitado; carla es miembro
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('ws', public.create_workspace('Equipo')::text);
insert into public.pages (workspace_id, title, icon, position) values (tst.get('ws'), 'Raíz', '📘', 'a0');
insert into tst.vals select 'root', id::text from public.pages where title = 'Raíz';
insert into public.pages (workspace_id, parent_id, title, position) values (tst.get('ws'), tst.get('root'), 'Hija', 'a0');
insert into tst.vals select 'child', id::text from public.pages where title = 'Hija';
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Otra', 'a1');
insert into tst.vals select 'other', id::text from public.pages where title = 'Otra';
select public.share_page_with_email(tst.get('root'), 'beto@example.test', 'comment');
select public.share_page_with_email(tst.get('other'), 'beto@example.test', 'edit');
reset role;
insert into public.workspace_members (workspace_id, user_id, role)
values (tst.get('ws'), '00000000-0000-0000-0000-0000000000c3', 'member');
set local role authenticated;
-- A grant to a member (e.g. on someone's private page) is not a "shared with me" entry.
select public.share_page_with_email(tst.get('root'), 'carla@example.test', 'view');

-- ---------- my_page_access ----------
select is(public.my_page_access(tst.get('root')), 'full_access'::public.page_access,
          'a workspace member has full access');
select tst.login('00000000-0000-0000-0000-0000000000b2');
select is(public.my_page_access(tst.get('root')), 'comment'::public.page_access,
          'a guest gets the access they were granted');
select is(public.my_page_access(tst.get('child')), 'comment'::public.page_access,
          'the grant covers the subpages');
select tst.login('00000000-0000-0000-0000-0000000000c3');
select is(public.my_page_access(tst.get('other')), 'full_access'::public.page_access,
          'membership wins over an explicit grant');
select tst.login('00000000-0000-0000-0000-0000000000d4');
select is(public.my_page_access(tst.get('root')), null, 'a stranger has no access');
select is(public.my_page_access('00000000-0000-0000-0000-000000000000'), null,
          'an unknown page has no access');

-- ---------- list_shared_with_me ----------
select tst.login('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.list_shared_with_me()), 2,
          'a guest sees both pages shared with them');
select is((select title || '|' || icon || '|' || access::text || '|' || workspace_name
             from public.list_shared_with_me() where id = tst.get('root')),
          'Raíz|📘|comment|Equipo', 'with title, icon, access and workspace name');
select is((select count(*)::int from public.list_shared_with_me() where id = tst.get('child')), 0,
          'subpages are reached from the shared page, not listed');

select tst.login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::int from public.list_shared_with_me()), 0,
          'pages of your own workspaces are not listed');

select tst.login('00000000-0000-0000-0000-0000000000a1');
update public.pages set archived_at = now() where id = tst.get('other');
select tst.login('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::int from public.list_shared_with_me()), 1,
          'pages in the trash are not listed');

reset role;
set local role anon;
select throws_ok($$ select * from public.list_shared_with_me() $$, '42501', null,
                 'anonymous visitors cannot list shares');
select throws_ok($$ select public.my_page_access(gen_random_uuid()) $$, '42501', null,
                 'anonymous visitors cannot ask for access');

select * from finish();
rollback;
