-- Invitaciones y roles: un administrador no puede crear otros administradores
-- (ni con set_member_role ni invitando con rol 'admin').
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');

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
insert into tst.vals values ('ws', public.create_workspace('Roles'));
insert into tst.vals values ('tok', public.create_invitation(tst.get('ws')::uuid, 'beto@example.test', 'member'));
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select public.accept_invitation(tst.get('tok'));
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000b2', 'admin');

-- beto (admin)
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'admin') $$,
                 'P0001', 'insufficient_role', 'admins cannot invite other admins');
select lives_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'member') $$,
                'admins can invite members');
select is((select role::text from public.workspace_invitations
            where workspace_id = tst.get('ws')::uuid and email = 'carla@example.test'), 'member',
          'the invitation keeps the member role');

-- ana (owner)
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select lives_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'admin') $$,
                'the owner can invite admins');
select is((select role::text from public.workspace_invitations
            where workspace_id = tst.get('ws')::uuid and email = 'carla@example.test'), 'admin',
          'renewing replaces the previous invitation with the new role');
select is((select count(*)::int from public.workspace_invitations
            where workspace_id = tst.get('ws')::uuid and accepted_at is null), 1,
          'only one pending invitation per email');

-- privilegios intactos tras create or replace
reset role;
select ok(not has_function_privilege('anon', 'public.create_invitation(uuid, text, public.workspace_role)', 'execute'),
          'anon still cannot execute create_invitation');
select ok(has_function_privilege('authenticated', 'public.create_invitation(uuid, text, public.workspace_role)', 'execute'),
          'authenticated can execute create_invitation');

select * from finish();
rollback;
