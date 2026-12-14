-- Realtime: los cambios de páginas emiten solo ids al tema correcto, y mover entre
-- secciones avisa también al tema de origen.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');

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
-- Mensajes emitidos en esta transacción (realtime.messages se particiona por día).
create function tst.sent(p_topic text) returns setof jsonb language sql security definer set search_path = '' as $$
  select payload from realtime.messages where topic = p_topic and inserted_at >= now() - interval '1 minute'
$$;
grant execute on function tst.sent(text) to public;

set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('ws', public.create_workspace('Tiempo real'));
insert into tst.vals values ('page', gen_random_uuid()::text);
insert into public.pages (id, workspace_id, title, position)
  values (tst.get('page')::uuid, tst.get('ws')::uuid, 'Secreto', 'a0');

select ok(exists (select 1 from tst.sent('ws:' || tst.get('ws')) p
                   where p ->> 'id' = tst.get('page') and p ->> 'op' = 'INSERT'),
          'creating a workspace page notifies the workspace topic');
select ok(not exists (select 1 from tst.sent('ws:' || tst.get('ws')) p where p ? 'title'),
          'payloads carry ids only, never titles');

update public.pages set private_owner_id = '00000000-0000-0000-0000-0000000000a1'
 where id = tst.get('page')::uuid;

select ok(exists (select 1 from tst.sent('ws:' || tst.get('ws')) p
                   where p ->> 'id' = tst.get('page') and p ->> 'op' = 'MOVED_OUT'),
          'moving a page to the private section notifies the workspace topic it left');
select ok(exists (select 1 from tst.sent('user:00000000-0000-0000-0000-0000000000a1') p
                   where p ->> 'id' = tst.get('page') and p ->> 'op' = 'UPDATE'),
          'and the owner''s private topic it joined');

select * from finish();
rollback;
