-- Fase 7: borrado de cuenta (RGPD).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test', '{"full_name": "Beto"}');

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

-- ana: «Solo Ana» (sola), «Compartido» (con beto de miembro); beto: «De Beto» con ana de miembro.
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('solo', public.create_workspace('Solo Ana')::text);
insert into tst.vals values ('shared', public.create_workspace('Compartido')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('solo'), 'Notas', 'a0');
select tst.login('00000000-0000-0000-0000-0000000000b2');
insert into tst.vals values ('beto', public.create_workspace('De Beto')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('beto'), 'Común', 'a0');
reset role;
insert into public.workspace_members (workspace_id, user_id, role) values
  (tst.get('shared'), '00000000-0000-0000-0000-0000000000b2', 'member'),
  (tst.get('beto'), '00000000-0000-0000-0000-0000000000a1', 'member');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into public.pages (workspace_id, private_owner_id, title, position)
values (tst.get('beto'), '00000000-0000-0000-0000-0000000000a1', 'Diario de Ana', 'a1');
insert into tst.vals select 'private', id::text from public.pages where title = 'Diario de Ana';
reset role;
insert into public.files (workspace_id, object_path, mime_type, size_bytes, uploaded_at) values
  (tst.get('solo'), tst.get('solo') || '/f1/foto.png', 'image/png', 10, now());
insert into public.files (workspace_id, page_id, object_path, mime_type, size_bytes, uploaded_at) values
  (tst.get('beto'), tst.get('private'), tst.get('beto') || '/f2/diario.png', 'image/png', 10, now());
insert into public.files (workspace_id, object_path, mime_type, size_bytes, uploaded_at) values
  (tst.get('beto'), tst.get('beto') || '/f3/comun.png', 'image/png', 10, now());

select ok(not has_function_privilege('anon', 'public.delete_my_account(text)', 'execute'),
          'anonymous visitors cannot call it');

set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.delete_my_account('otra@example.test') $$, 'P0001',
                 'confirmation_mismatch', 'the confirmation must be the account email');
select throws_ok($$ select public.delete_my_account('ana@example.test') $$, 'P0001',
                 'account_owns_shared_workspaces', 'an owned workspace with members blocks it');

reset role;
delete from public.workspace_members
 where workspace_id = tst.get('shared') and user_id = '00000000-0000-0000-0000-0000000000b2';
insert into public.subscriptions (id, workspace_id, stripe_customer_id, status, price_id)
values ('sub_t1', tst.get('solo'), 'cus_t1', 'active', 'price_t');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.delete_my_account('ana@example.test') $$, 'P0001',
                 'workspace_has_active_subscription', 'an active subscription blocks it');

reset role;
update public.subscriptions set status = 'canceled' where id = 'sub_t1';
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals select 'paths', array_to_string(public.delete_my_account('  ANA@example.test '), ',');

reset role;
select is((select v from tst.vals where k = 'paths'),
          tst.get('solo') || '/f1/foto.png,' || tst.get('beto') || '/f2/diario.png',
          'returns the storage objects to remove');
select ok(not exists (select 1 from auth.users where id = '00000000-0000-0000-0000-0000000000a1'),
          'the auth user is deleted');
select ok(not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000a1'),
          'the profile is deleted');
select ok(not exists (select 1 from public.workspaces where id in (tst.get('solo'), tst.get('shared'))),
          'workspaces where the user was alone are deleted');
select ok(exists (select 1 from public.workspaces where id = tst.get('beto')),
          'other workspaces stay');
select ok(not exists (select 1 from public.pages where id = tst.get('private')),
          'private pages in other workspaces are deleted');
select is((select count(*)::int from public.files where workspace_id = tst.get('beto')), 1,
          'files of other people stay');
select ok(not exists (select 1 from public.workspace_members
                        where user_id = '00000000-0000-0000-0000-0000000000a1'),
          'memberships are gone');
select ok(exists (select 1 from public.pages where workspace_id = tst.get('beto') and title = 'Común'),
          'shared pages stay');

select * from finish();
rollback;
