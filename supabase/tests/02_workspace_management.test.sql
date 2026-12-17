-- RPC de gestión de workspaces: slug, invitaciones, límite de miembros, roles,
-- expulsión, salida, traspaso de propiedad y borrado.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla@example.test'),
  ('00000000-0000-0000-0000-0000000000d4', 'dani@example.test');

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

-- ---------- creación con slug automático ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('ws', public.create_workspace('Équipo Ána'));
select matches((select slug from public.workspaces where id = tst.get('ws')::uuid),
               '^equipo-ana-[0-9a-f]{6}$', 'slug generated from the name (lowercase, no accents)');
select throws_ok($$ select public.create_workspace('   ') $$, '22023', 'invalid_workspace_name', 'empty name rejected');
select throws_ok($$ select public.create_workspace('X', 'Mayúsculas no') $$, '23514', null, 'invalid explicit slug rejected');

-- beto entra como miembro (vía invitación)
select ok(char_length(public.create_invitation(tst.get('ws')::uuid, 'BETO@example.test', 'member')) = 43,
          'owner creates an invitation and gets a 43-char token');
select throws_ok($$ insert into public.workspace_invitations (workspace_id, email, token_hash, invited_by)
                    values (tst.get('ws')::uuid, 'x@example.test', '\x00', auth.uid()) $$,
                 '42501', null, 'invitations cannot be inserted directly');
-- el token se renueva: la invitación anterior deja de valer
insert into tst.vals values ('tok_beto', public.create_invitation(tst.get('ws')::uuid, 'beto@example.test', 'member'));
select is((select count(*)::int from public.workspace_invitations where email = 'beto@example.test'), 1,
          're-inviting replaces the pending invitation');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'no-es-un-email', 'member') $$,
                 'P0001', 'invalid_email', 'invalid email rejected');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'x@example.test', 'owner') $$,
                 'P0001', 'invalid_role', 'cannot invite as owner');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'ana@example.test', 'member') $$,
                 'P0001', 'already_member', 'cannot invite an existing member');

reset role;
select is((select count(*)::int from public.workspace_invitations
            where token_hash = extensions.digest(tst.get('tok_beto'), 'sha256')), 1,
          'only the sha256 of the token is stored');
set local role authenticated;

select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select is(public.get_invitation(tst.get('tok_beto')) ->> 'status', 'pending', 'invitation preview shows status');
select is(public.get_invitation('token-inexistente'), null, 'unknown token has no preview');
select throws_ok($$ select public.accept_invitation(tst.get('tok_beto')) $$,
                 'P0001', 'invitation_email_mismatch', 'invitation is bound to the invited email');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'member') $$,
                 '42501', 'forbidden', 'non-members cannot invite');

select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select is(public.accept_invitation(tst.get('tok_beto')), tst.get('ws')::uuid, 'invited user joins');
select throws_ok($$ select public.accept_invitation(tst.get('tok_beto')) $$,
                 'P0001', 'invitation_invalid', 'an invitation works only once');
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'member') $$,
                 '42501', 'forbidden', 'plain members cannot invite');

-- ---------- límite de miembros (Free: 3, cuentan las invitaciones pendientes) ----------
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('tok_carla', public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'member'));
select throws_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'dani@example.test', 'member') $$,
                 'P0001', 'plan_limit_members', 'member limit counts pending invitations');
select lives_ok($$ select public.create_invitation(tst.get('ws')::uuid, 'carla@example.test', 'admin') $$,
                'renewing an invitation does not count twice');

reset role;
delete from tst.vals where k = 'tok_carla';
insert into tst.vals values ('tok_carla', 'tok-carla-fijo');
update public.workspace_invitations set token_hash = extensions.digest('tok-carla-fijo', 'sha256'), role = 'member'
 where email = 'carla@example.test';
update public.plan_limits set max_members = 2 where plan = 'free';
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select throws_ok($$ select public.accept_invitation(tst.get('tok_carla')) $$,
                 'P0001', 'plan_limit_members', 'accepting is blocked when the workspace is full');
reset role;
update public.plan_limits set max_members = 3 where plan = 'free';
set local role authenticated;
select lives_ok($$ select public.accept_invitation(tst.get('tok_carla')) $$, 'accepting works when there is room');

-- ---------- roles ----------
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select throws_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000c3', 'admin') $$,
                 '42501', 'forbidden', 'members cannot change roles');

select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select lives_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000b2', 'admin') $$,
                'owner promotes a member to admin');
select throws_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000b2', 'owner') $$,
                 'P0001', 'invalid_role', 'ownership only changes by transfer');
select throws_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000a1', 'member') $$,
                 'P0001', 'cannot_change_own_role', 'cannot change your own role');

select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select lives_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000c3', 'admin') $$,
                'admin promotes a member');
select throws_ok($$ select public.set_member_role(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000c3', 'member') $$,
                 'P0001', 'insufficient_role', 'admin cannot demote another admin');
select throws_ok($$ select public.remove_member(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000a1') $$,
                 'P0001', 'insufficient_role', 'admin cannot remove the owner');
select throws_ok($$ select public.remove_member(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000b2') $$,
                 'P0001', 'use_leave_workspace', 'cannot remove yourself');

-- ---------- expulsión: el expulsado pierde el acceso, también a sus páginas privadas ----------
select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
insert into public.pages (workspace_id, title, position, private_owner_id)
values (tst.get('ws')::uuid, 'Privada de Carla', 'a0', auth.uid());
insert into public.pages (workspace_id, title, position) values (tst.get('ws')::uuid, 'Compartida', 'a1');
select is((select count(*)::int from public.pages), 2, 'member sees workspace and own private pages');

select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select lives_ok($$ select public.remove_member(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000c3') $$,
                'owner removes an admin');
select is((select count(*)::int from public.pages where title = 'Privada de Carla'), 0,
          'owner never sees other members'' private pages');

select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select is((select count(*)::int from public.pages), 0, 'removed member loses access, including own private pages');
select is(private.can_read_topic('ws:' || tst.get('ws')), false, 'removed member cannot join the workspace topic');
select is(private.page_access_by_id((select id from public.pages where title = 'Privada de Carla')), null,
          'no access level left');

-- ---------- salida y traspaso ----------
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
select throws_ok($$ select public.leave_workspace(tst.get('ws')::uuid) $$,
                 'P0001', 'owner_cannot_leave', 'owner cannot leave');
select throws_ok($$ select public.transfer_ownership(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000d4') $$,
                 'P0001', 'member_not_found', 'cannot transfer to a non-member');
select lives_ok($$ select public.transfer_ownership(tst.get('ws')::uuid, '00000000-0000-0000-0000-0000000000b2') $$,
                'owner transfers ownership');
select is((select role::text from public.workspace_members where user_id = '00000000-0000-0000-0000-0000000000b2'),
          'owner', 'new owner');
select is((select role::text from public.workspace_members where user_id = auth.uid()), 'admin',
          'previous owner becomes admin');
select lives_ok($$ select public.leave_workspace(tst.get('ws')::uuid) $$, 'admin can leave');
select is((select count(*)::int from public.workspaces where id = tst.get('ws')::uuid), 0,
          'after leaving, the workspace is no longer visible');

-- ---------- auditoría y borrado ----------
select tst.login('00000000-0000-0000-0000-0000000000b2', 'beto@example.test');
select ok((select count(*) from public.audit_log where workspace_id = tst.get('ws')::uuid) >= 8,
          'sensitive actions are audited');
select throws_ok($$ select public.delete_workspace(tst.get('ws')::uuid, 'otro-slug') $$,
                 'P0001', 'confirmation_mismatch', 'deleting requires typing the slug');
reset role;
insert into public.subscriptions (id, workspace_id, stripe_customer_id, status, price_id)
values ('sub_test', tst.get('ws')::uuid, 'cus_test', 'active', 'price_test');
set local role authenticated;
select throws_ok($$ select public.delete_workspace(tst.get('ws')::uuid, (select slug from public.workspaces where id = tst.get('ws')::uuid)) $$,
                 'P0001', 'workspace_has_active_subscription', 'cannot delete with an active subscription');
reset role;
update public.subscriptions set status = 'canceled' where id = 'sub_test';
set local role authenticated;
select lives_ok($$ select public.delete_workspace(tst.get('ws')::uuid, (select slug from public.workspaces where id = tst.get('ws')::uuid)) $$,
                'owner deletes the workspace');
reset role;
select is((select count(*)::int from public.pages where workspace_id = tst.get('ws')::uuid), 0,
          'deleting a workspace deletes its pages');

select * from finish();
rollback;
