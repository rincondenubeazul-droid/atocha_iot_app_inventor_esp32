-- Fase 5: créditos de IA, cola de indexado y búsqueda para el chat.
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
-- Same direction for every component: identical vectors, similarity 1.
create function tst.vec() returns extensions.vector language sql as $$
  select array_fill(0.03::real, array[1024])::extensions.vector
$$;
grant execute on function tst.vec() to public;

-- ana: propietaria de «Equipo» con «Plan de lanzamiento» (de todos) y una privada;
-- carla: miembro; beto: sin acceso.
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('ws', public.create_workspace('Equipo')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Plan de lanzamiento', 'a0');
insert into tst.vals select 'plan', id::text from public.pages where title = 'Plan de lanzamiento';
insert into public.pages (workspace_id, title, position, private_owner_id)
values (tst.get('ws'), 'Diario privado', 'a1', '00000000-0000-0000-0000-0000000000a1');
insert into tst.vals select 'diary', id::text from public.pages where title = 'Diario privado';
reset role;
insert into public.workspace_members (workspace_id, user_id, role)
values (tst.get('ws'), '00000000-0000-0000-0000-0000000000c3', 'member');
update public.page_contents set plain_text = 'La campaña de lanzamiento empieza en marzo con publicidad.'
 where page_id = tst.get('plan');
update public.page_contents set plain_text = 'Notas personales sobre la campaña.'
 where page_id = tst.get('diary');

-- -----------------------------------------------------------------------------
-- Privilegios: solo el servidor reserva, ajusta e indexa
-- -----------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.ai_reserve_credits(uuid, integer)', 'execute'),
          'users cannot reserve credits');
select ok(not has_function_privilege('authenticated',
          'public.ai_settle_credits(uuid, uuid, public.ai_feature, text, integer, integer, integer, integer, integer)',
          'execute'), 'users cannot settle credits');
select ok(not has_function_privilege('authenticated', 'public.ai_claim_index_batch(integer, uuid)', 'execute'),
          'users cannot claim the index queue');
select ok(not has_function_privilege('authenticated', 'public.ai_store_page_chunks(uuid, text, text, jsonb, integer)', 'execute'),
          'users cannot write chunks');
select ok(not has_function_privilege('anon', 'public.match_page_chunks(uuid, extensions.vector, integer)', 'execute'),
          'anonymous visitors cannot search');
select ok(not has_function_privilege('anon', 'public.match_pages_by_text(uuid, text, integer)', 'execute'),
          'anonymous visitors cannot search by text');
select ok(has_function_privilege('service_role', 'public.ai_reserve_credits(uuid, integer)', 'execute'),
          'the server reserves credits');

-- -----------------------------------------------------------------------------
-- Créditos (plan free: 300 al mes)
-- -----------------------------------------------------------------------------
set local role service_role;
select is(public.ai_reserve_credits(tst.get('ws'), 200), 100, 'reserving returns the remaining credits');
select throws_ok($$ select public.ai_reserve_credits(tst.get('ws'), 150) $$, 'P0001', 'plan_limit_ai',
                 'a reservation over the monthly limit is refused');
select lives_ok($$ select public.ai_settle_credits(tst.get('ws'), '00000000-0000-0000-0000-0000000000a1',
                    'summarize', 'claude-opus-5-5', 200, 35, 1200, 400, 0) $$,
                'settling adjusts the reservation to the real cost');
reset role;
select is((select value from public.usage_counters where workspace_id = tst.get('ws') and metric = 'ai_credits'),
          35, 'the counter keeps only the real cost');
select is((select credits from public.usage_events where workspace_id = tst.get('ws') and feature = 'summarize'),
          35, 'the ledger records the real cost');
set local role service_role;
select lives_ok($$ select public.ai_settle_credits(tst.get('ws'), null, 'chat', 'claude-opus-5-5', 500, 0, 0, 0, 0) $$,
                'settling below zero');
reset role;
select is((select value from public.usage_counters where workspace_id = tst.get('ws') and metric = 'ai_credits'),
          0, 'the counter never goes below zero');

set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000c3');
select is((public.get_workspace_usage(tst.get('ws'))->>'ai_credits_limit')::integer, 300,
          'members see the monthly AI limit');
select is((public.get_workspace_usage(tst.get('ws'))->>'ai_credits_used')::integer, 0,
          'members see the credits used this month');
select tst.login('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$ select public.get_workspace_usage(tst.get('ws')) $$, '42501', null,
                 'outsiders cannot see the usage');
reset role;

-- -----------------------------------------------------------------------------
-- Cola de indexado
-- -----------------------------------------------------------------------------
select ok(exists (select 1 from private.index_queue where page_id = tst.get('plan')),
          'changing the text queues the page');
set local role service_role;
insert into tst.vals select 'hash', content_hash from public.ai_claim_index_batch(10, tst.get('ws'))
 where page_id = tst.get('plan');
select isnt(tst.get('hash')::text, null, 'a batch returns the queued page');
select is((select count(*)::integer from public.ai_claim_index_batch(10, tst.get('ws'))), 0,
          'claimed pages are not handed out again');
select is(public.ai_store_page_chunks(tst.get('plan'), 'otro-hash', 'voyage-4', '[]'::jsonb, 0), false,
          'chunks of an outdated text are not stored');
select is(public.ai_store_page_chunks(tst.get('plan'), (select v from tst.vals where k = 'hash'), 'voyage-4',
            jsonb_build_array(jsonb_build_object('index', 0, 'content', 'Plan de lanzamiento: campaña en marzo',
              'tokens', 9, 'embedding', to_jsonb(array_fill(0.03, array[1024]))),
              jsonb_build_object('index', 1, 'content', 'Presupuesto de publicidad',
              'tokens', 5, 'embedding', to_jsonb(array_fill(-0.03, array[1024])))), 14),
          true, 'chunks of the current text are stored');
reset role;
select is((select count(*)::integer from public.page_chunks where page_id = tst.get('plan')), 2,
          'both chunks are saved');
select ok(not exists (select 1 from private.index_queue where page_id = tst.get('plan')),
          'a stored page leaves the queue');
select is((select input_tokens from public.usage_events where workspace_id = tst.get('ws') and feature = 'embed'), 14,
          'embedding tokens are recorded without credits');

-- Fragmentos de la página privada de ana
set local role service_role;
select public.ai_claim_index_batch(10, tst.get('ws'));
select public.ai_store_page_chunks(tst.get('diary'),
         (select content_hash from public.page_contents where page_id = tst.get('diary')), 'voyage-4',
         jsonb_build_array(jsonb_build_object('index', 0, 'content', 'Notas personales',
           'tokens', 3, 'embedding', to_jsonb(array_fill(0.03, array[1024])))), 3);
reset role;

set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
update public.pages set title = 'Plan de lanzamiento 2027' where id = tst.get('plan');
reset role;
select ok(exists (select 1 from private.index_queue where page_id = tst.get('plan')),
          'renaming a page queues it again');

-- -----------------------------------------------------------------------------
-- Búsqueda con permisos
-- -----------------------------------------------------------------------------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::integer from public.match_page_chunks(tst.get('ws'), tst.vec(), 10)), 3,
          'the owner finds her chunks, private ones included');
select is((select title from public.match_page_chunks(tst.get('ws'), tst.vec(), 1)), 'Plan de lanzamiento 2027',
          'results carry the page title, most similar first');
select tst.login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::integer from public.match_page_chunks(tst.get('ws'), tst.vec(), 10)), 2,
          'another member does not find chunks of a private page');
select tst.login('00000000-0000-0000-0000-0000000000b2');
select is((select count(*)::integer from public.match_page_chunks(tst.get('ws'), tst.vec(), 10)), 0,
          'outsiders find nothing');

select tst.login('00000000-0000-0000-0000-0000000000c3');
select is((select title from public.match_pages_by_text(tst.get('ws'), '¿Cuándo empieza la CAMPANA?', 5)),
          'Plan de lanzamiento 2027', 'text search ignores case and accents and respects privacy');
select is((select count(*)::integer from public.match_pages_by_text(tst.get('ws'), 'y o', 5)), 0,
          'short words alone match nothing');
reset role;
update public.pages set archived_at = now() where id = tst.get('plan');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000c3');
select is((select count(*)::integer from public.match_page_chunks(tst.get('ws'), tst.vec(), 10)), 0,
          'pages in the trash are not searched');
reset role;

select * from finish();
rollback;
