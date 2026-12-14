-- Núcleo de RLS: árbol de páginas, secciones, invitados, BD, enlaces públicos,
-- invitaciones y límites de plan. (Derivado de la validación de la Fase 0.)
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'alice@example.test'),
  ('00000000-0000-0000-0000-00000000000b', 'bob@example.test'),
  ('00000000-0000-0000-0000-00000000000c', 'carol@example.test'),
  ('00000000-0000-0000-0000-00000000000d', 'dave@example.test');

create schema tst;
grant usage on schema tst to public;
create function tst.login(p_uid text, p_email text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_uid, 'email', p_email, 'role', 'authenticated')::text, true);
$$;
grant execute on function tst.login(text, text) to public;
create table tst.ids (k text primary key, v uuid);
grant all on tst.ids to public;

-- ---------- alice creates a workspace ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-00000000000a', 'alice@example.test');
insert into tst.ids values ('ws', public.create_workspace('Equipo Alicia', 'equipo-alicia'));
select is((select role::text from public.workspace_members where user_id = auth.uid()), 'owner', 'creator is owner');

-- pages: A (workspace) > B > C, and P (private to alice)
insert into public.pages (id, workspace_id, title, position) values
  ('10000000-0000-0000-0000-00000000000a', (select v from tst.ids where k='ws'), 'A', 'a0');
insert into public.pages (id, workspace_id, parent_id, title, position) values
  ('10000000-0000-0000-0000-00000000000b', (select v from tst.ids where k='ws'), '10000000-0000-0000-0000-00000000000a', 'B', 'a0');
insert into public.pages (id, workspace_id, parent_id, title, position) values
  ('10000000-0000-0000-0000-00000000000c', (select v from tst.ids where k='ws'), '10000000-0000-0000-0000-00000000000b', 'C', 'a0');
insert into public.pages (id, workspace_id, title, position, private_owner_id) values
  ('10000000-0000-0000-0000-0000000000ff', (select v from tst.ids where k='ws'), 'P', 'a1', auth.uid());
select is((select cardinality(path) from public.pages where id = '10000000-0000-0000-0000-00000000000c'), 3, 'path depth computed');
select is((select count(*)::int from public.page_contents), 4, 'page_contents auto-created');
select is((select created_by from public.pages where id = '10000000-0000-0000-0000-00000000000c'), auth.uid(), 'created_by set by trigger');

-- path spoofing is impossible (no column privilege)
select throws_ok($$ update public.pages set path = '{}' where id = '10000000-0000-0000-0000-00000000000c' $$,
  '42501', null, 'client cannot write path');
select throws_ok($$ insert into public.pages (workspace_id, title, position, created_by) values
  ((select v from tst.ids where k='ws'), 'x', 'a9', '00000000-0000-0000-0000-00000000000d') $$,
  '42501', null, 'client cannot set created_by');

-- add bob as member (would be accept_invitation in the app)
reset role;
insert into public.workspace_members values ((select v from tst.ids where k='ws'), '00000000-0000-0000-0000-00000000000b', 'member');

-- ---------- bob (member) ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-00000000000b', 'bob@example.test');
select is((select count(*)::int from public.pages), 3, 'member sees workspace pages but not private page');
select is((select count(*)::int from public.page_contents), 3, 'member sees contents of visible pages only');
select throws_ok($$ insert into public.pages (workspace_id, title, position, private_owner_id) values
  ((select v from tst.ids where k='ws'), 'hack', 'a2', '00000000-0000-0000-0000-00000000000a') $$,
  '42501', null, 'cannot create private page for someone else');
select lives_ok($$ update public.pages set title = 'B editado' where id = '10000000-0000-0000-0000-00000000000b' $$, 'member can edit');
select is((select last_edited_by from public.pages where id = '10000000-0000-0000-0000-00000000000b'), auth.uid(), 'last_edited_by set');
select is(public.create_workspace('Bob WS', 'bob-ws') is not null, true, 'bob can create his own workspace');
select is((select count(*)::int from public.workspaces), 2, 'bob sees his 2 workspaces');

-- ---------- dave (outsider) ----------
select tst.login('00000000-0000-0000-0000-00000000000d', 'dave@example.test');
select is((select count(*)::int from public.pages), 0, 'outsider sees no pages');
select is((select count(*)::int from public.profiles), 1, 'outsider sees only own profile');
select is(private.can_read_topic('ws:' || (select v from tst.ids where k='ws')), false, 'outsider cannot join workspace topic');

-- ---------- alice shares B with carol (view) ----------
select tst.login('00000000-0000-0000-0000-00000000000a', 'alice@example.test');
insert into public.page_members (page_id, user_id, access, granted_by)
values ('10000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 'view', auth.uid());

select tst.login('00000000-0000-0000-0000-00000000000c', 'carol@example.test');
select set_eq($$ select title from public.pages $$, array['B editado', 'C'], 'guest sees shared subtree only');
select is((select count(*)::int from public.workspaces), 0, 'guest does not see workspace row (MVP)');
update public.pages set title = 'pwned' where id = '10000000-0000-0000-0000-00000000000b';
select is((select title from public.pages where id = '10000000-0000-0000-0000-00000000000b'), 'B editado', 'view guest cannot edit (0 rows updated)');
select throws_ok($$ insert into public.comment_threads (page_id, created_by) values
  ('10000000-0000-0000-0000-00000000000b', auth.uid()) $$, '42501', null, 'view guest cannot comment');
select is(private.can_read_topic('page:10000000-0000-0000-0000-00000000000c'), true, 'guest can join page topic of shared subtree');

-- ---------- moves ----------
select tst.login('00000000-0000-0000-0000-00000000000a', 'alice@example.test');
update public.pages set parent_id = '10000000-0000-0000-0000-00000000000a' where id = '10000000-0000-0000-0000-00000000000c';
select is((select path from public.pages where id = '10000000-0000-0000-0000-00000000000c'),
  array['10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000c']::uuid[], 'move recomputes path');
select throws_ok($$ update public.pages set parent_id = '10000000-0000-0000-0000-00000000000c' where id = '10000000-0000-0000-0000-00000000000a' $$,
  '42501', null, 'cannot move a page inside its own subtree');
-- move B (and C again) under the private page P
update public.pages set parent_id = '10000000-0000-0000-0000-00000000000b' where id = '10000000-0000-0000-0000-00000000000c';
update public.pages set parent_id = '10000000-0000-0000-0000-0000000000ff' where id = '10000000-0000-0000-0000-00000000000b';
select is((select count(*)::int from public.pages where private_owner_id = auth.uid()), 3, 'subtree inherits private section');
select is((select cardinality(path) from public.pages where id = '10000000-0000-0000-0000-00000000000c'), 3, 'descendant path cascaded');

select tst.login('00000000-0000-0000-0000-00000000000b', 'bob@example.test');
select is((select count(*)::int from public.pages where workspace_id = (select v from tst.ids where k='ws')), 1,
  'member no longer sees subtree moved to private');

-- ---------- trash cascade ----------
select tst.login('00000000-0000-0000-0000-00000000000a', 'alice@example.test');
update public.pages set archived_at = now(), archived_by = auth.uid() where id = '10000000-0000-0000-0000-0000000000ff';
select is((select count(*)::int from public.pages where archived_at is not null), 3, 'archive cascades to subtree');
update public.pages set archived_at = null, archived_by = null where id = '10000000-0000-0000-0000-0000000000ff';
select is((select count(*)::int from public.pages where archived_at is not null), 0, 'restore cascades');

-- ---------- databases ----------
insert into public.pages (id, workspace_id, kind, title, position) values
  ('20000000-0000-0000-0000-00000000000d', (select v from tst.ids where k='ws'), 'database', 'Tareas', 'a3');
insert into public.database_properties (id, database_id, workspace_id, name, type, position) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'Nombre', 'title', 'a0'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'Puntos', 'number', 'a1'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-000000000000', 'Fecha', 'date', 'a2');
select is((select workspace_id from public.database_properties where id = '30000000-0000-0000-0000-000000000002'),
  (select v from tst.ids where k='ws'), 'property workspace_id derived from database');
select throws_ok($$ insert into public.database_properties (database_id, workspace_id, name, type, position) values
  ('20000000-0000-0000-0000-00000000000d', (select v from tst.ids where k='ws'), 'Otro', 'title', 'a3') $$,
  '23505', null, 'only one title property');
select lives_ok($$ insert into public.pages (id, workspace_id, parent_id, title, position, properties) values
  ('20000000-0000-0000-0000-0000000000e1', (select v from tst.ids where k='ws'), '20000000-0000-0000-0000-00000000000d', 'Fila 1', 'a0',
   '{"30000000-0000-0000-0000-000000000002": 5, "30000000-0000-0000-0000-000000000003": {"start": "2027-01-15", "end": null}}') $$,
  'valid row properties accepted');
select is((select database_id from public.pages where id = '20000000-0000-0000-0000-0000000000e1'),
  '20000000-0000-0000-0000-00000000000d'::uuid, 'row gets database_id');
select throws_ok($$ update public.pages set properties = '{"30000000-0000-0000-0000-000000000002": "cinco"}'
  where id = '20000000-0000-0000-0000-0000000000e1' $$, '23514', null, 'wrong type rejected');
select throws_ok($$ update public.pages set properties = '{"nope": 1}'
  where id = '20000000-0000-0000-0000-0000000000e1' $$, '23514', null, 'unknown property rejected');
select throws_ok($$ update public.pages set properties = '{"30000000-0000-0000-0000-000000000002": 1}'
  where id = '10000000-0000-0000-0000-00000000000a' $$, '23514', null, 'non-row pages cannot have properties');
delete from public.database_properties where id = '30000000-0000-0000-0000-000000000002';
select is((select properties ? '30000000-0000-0000-0000-000000000002' from public.pages where id = '20000000-0000-0000-0000-0000000000e1'),
  false, 'deleting a property clears row values');

-- ---------- public share link (anonymous) ----------
insert into public.share_links (page_id, workspace_id, token, access, allow_anonymous, created_by) values
  ('10000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-000000000000',
   'tok_publico_0123456789abcdefghijklmnopqrstuvwxyz', 'view', true, auth.uid());
reset role;
set local role anon;
select is(public.get_shared_page('tok_publico_0123456789abcdefghijklmnopqrstuvwxyz') ->> 'title', 'A', 'anonymous can read a published page');
select is(public.get_shared_page('tok_publico_0123456789abcdefghijklmnopqrstuvwxyz', '20000000-0000-0000-0000-00000000000d'), null, 'but not pages outside the shared subtree');
select throws_ok($$ select count(*) from public.pages $$, '42501', null, 'anon has no table access');

-- ---------- invitation ----------
reset role;
insert into public.workspace_invitations (workspace_id, email, role, token_hash, invited_by)
values ((select v from tst.ids where k='ws'), 'dave@example.test', 'member', extensions.digest('tok-invite', 'sha256'), '00000000-0000-0000-0000-00000000000a');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-00000000000c', 'carol@example.test');
select throws_ok($$ select public.accept_invitation('tok-invite') $$, 'P0001', 'invitation_email_mismatch', 'invitation bound to the invited email');
select tst.login('00000000-0000-0000-0000-00000000000d', 'dave@example.test');
select is(public.accept_invitation('tok-invite'), (select v from tst.ids where k='ws'), 'invited user joins');

-- ---------- plan limits & AI credits (server side) ----------
reset role;
update public.plan_limits set max_pages = (select count(*) from public.pages where workspace_id = (select v from tst.ids where k='ws')) where plan = 'free';
set local role authenticated;
select tst.login('00000000-0000-0000-0000-00000000000a', 'alice@example.test');
select throws_ok($$ insert into public.pages (workspace_id, title, position) values ((select v from tst.ids where k='ws'), 'una más', 'b0') $$,
  'P0001', 'plan_limit_pages', 'free page limit enforced in DB');
select throws_ok($$ select private.reserve_ai_credits((select v from tst.ids where k='ws'), 1) $$,
  '42501', null, 'clients cannot reserve AI credits directly');
reset role;
select is(private.reserve_ai_credits((select v from tst.ids where k='ws'), 299), 1, 'server reserves credits');
select throws_ok($$ select private.reserve_ai_credits((select v from tst.ids where k='ws'), 2) $$,
  'P0001', 'plan_limit_ai', 'AI monthly limit enforced');

select * from finish();
rollback;
