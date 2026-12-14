-- Uso del plan: recuentos agregados para miembros (incluidas páginas privadas ajenas).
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
create function tst.get(p_k text) returns text language sql as $$ select v from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;

set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('ws', public.create_workspace('Uso'));
insert into public.pages (workspace_id, title, position, private_owner_id)
  values (tst.get('ws')::uuid, 'Privada de Ana', 'a0', '00000000-0000-0000-0000-0000000000a1');
insert into public.pages (workspace_id, title, position) values (tst.get('ws')::uuid, 'Compartida', 'a1');
insert into tst.vals values ('token', public.create_invitation(tst.get('ws')::uuid, 'beto@example.test', 'member'));

select is((public.get_workspace_usage(tst.get('ws')::uuid) ->> 'pending_invitations')::int, 1,
          'pending invitations are counted');

select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select public.accept_invitation(tst.get('token'));

select is((public.get_workspace_usage(tst.get('ws')::uuid) ->> 'pages')::int, 2,
          'members see the page count used by the plan limit, other people''s private pages included');
select is((select count(*)::int from public.pages where workspace_id = tst.get('ws')::uuid), 1,
          'while RLS still hides the other member''s private page');
select is((public.get_workspace_usage(tst.get('ws')::uuid) ->> 'members')::int, 2, 'member count');
select is((public.get_workspace_usage(tst.get('ws')::uuid) ->> 'pending_invitations')::int, 0,
          'accepted invitations are no longer pending');
select is(public.get_workspace_usage(tst.get('ws')::uuid) ->> 'max_members', '3', 'free plan member limit');
select is(public.get_workspace_usage(tst.get('ws')::uuid) ->> 'max_pages', '300', 'free plan page limit');
select is(public.get_workspace_usage(tst.get('ws')::uuid) ->> 'plan', 'free', 'plan');

select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select throws_ok(format('select public.get_workspace_usage(%L)', tst.get('ws')),
                 '42501', 'forbidden', 'outsiders cannot read usage');

reset role;
select is(has_function_privilege('anon', 'public.get_workspace_usage(uuid)', 'execute'), false,
          'anon cannot execute get_workspace_usage');

select * from finish();
rollback;
