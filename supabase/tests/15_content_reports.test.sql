-- Denuncias de contenido: páginas publicadas (anónimas) y respuestas de la IA.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test', '{"full_name": "Beto"}');

create schema tst;
grant usage on schema tst to public;
create table tst.vals (k text primary key, v text);
grant all on tst.vals to public;
create function tst.get(p_k text) returns text language sql as $$ select v from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;

select ok(
  (select relrowsecurity from pg_class where oid = 'public.content_reports'::regclass),
  'content_reports tiene RLS activado'
);

-- Ana crea un espacio con una página publicada y otra privada.
set local role authenticated;
select set_config('request.jwt.claims',
                  '{"sub": "00000000-0000-0000-0000-0000000000a1", "role": "authenticated"}', true);
insert into tst.vals values ('ws', public.create_workspace('Equipo')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws')::uuid, 'Pública', 'a0');
insert into public.pages (workspace_id, title, position) values (tst.get('ws')::uuid, 'Interna', 'a1');
insert into tst.vals select 'pub', id::text from public.pages where title = 'Pública';
insert into tst.vals select 'int', id::text from public.pages where title = 'Interna';
insert into public.share_links (page_id, access, allow_anonymous) values (tst.get('pub')::uuid, 'view', true);
insert into tst.vals select 'token', token from public.share_links where page_id = tst.get('pub')::uuid;

-- Ana informa de una respuesta de la IA en su página y en el chat del espacio.
select lives_ok(
  $$ select public.report_content('ai_response', 'harmful', 'Inventa datos', null,
                                  tst.get('int')::uuid, null, 'Texto de la IA') $$,
  'un miembro informa de una respuesta de la IA en una página que puede leer'
);
select lives_ok(
  $$ select public.report_content('ai_response', 'offensive', null, null, null,
                                  tst.get('ws')::uuid, 'Respuesta del chat') $$,
  'un miembro informa de una respuesta del chat de su espacio'
);
select throws_ok(
  $$ select public.report_content('ai_response', 'offensive', null, null, null, null, '  ') $$,
  'P0001', 'validation', 'la respuesta de la IA es obligatoria'
);
select throws_ok(
  $$ select public.report_content('ai_response', 'nada', null, null, null, null, 'x') $$,
  'P0001', 'validation', 'el motivo tiene que ser uno de la lista'
);
select throws_ok(
  $$ select public.report_content('ai_response', 'other', repeat('x', 2001), null, null, null, 'x') $$,
  'P0001', 'validation', 'los detalles tienen un máximo de 2000 caracteres'
);

-- Los clientes no leen ni escriben la tabla directamente.
select throws_ok(
  $$ select count(*) from public.content_reports $$,
  '42501', null, 'authenticated no puede leer las denuncias'
);
select throws_ok(
  $$ insert into public.content_reports (kind, reason, excerpt) values ('ai_response', 'other', 'x') $$,
  '42501', null, 'authenticated no puede insertar denuncias directamente'
);

-- Beto (sin acceso) no puede denunciar páginas ni espacios ajenos como respuestas de la IA.
select set_config('request.jwt.claims',
                  '{"sub": "00000000-0000-0000-0000-0000000000b2", "role": "authenticated"}', true);
select throws_ok(
  $$ select public.report_content('ai_response', 'other', null, null, tst.get('int')::uuid, null, 'x') $$,
  'P0001', 'page_not_found', 'no se informa de la IA en una página sin acceso'
);
select throws_ok(
  $$ select public.report_content('ai_response', 'other', null, null, null, tst.get('ws')::uuid, 'x') $$,
  'P0001', 'forbidden', 'no se informa de la IA en un espacio ajeno'
);
reset role;

-- Un visitante anónimo denuncia la página publicada, pero no la interna.
set local role anon;
select set_config('request.jwt.claims', '{"role": "anon"}', true);
select lives_ok(
  $$ select public.report_content('published_page', 'spam', 'Publicidad', tst.get('token')) $$,
  'un visitante anónimo denuncia una página publicada'
);
select throws_ok(
  $$ select public.report_content('published_page', 'spam', null, tst.get('token'), tst.get('int')::uuid) $$,
  'P0001', 'invalid_share_link', 'no se puede denunciar una página fuera del enlace publicado'
);
select throws_ok(
  $$ select public.report_content('published_page', 'spam', null, 'token-que-no-existe') $$,
  'P0001', 'invalid_share_link', 'un enlace inexistente se rechaza'
);
select throws_ok(
  $$ select public.report_content('ai_response', 'spam', null, null, null, null, 'x') $$,
  'P0001', 'not_authenticated', 'los anónimos no informan de respuestas de la IA'
);
select throws_ok(
  $$ select count(*) from public.content_reports $$,
  '42501', null, 'anon no puede leer las denuncias'
);
reset role;

select results_eq(
  $$ select kind, reason, page_id::text, workspace_id::text, reporter_id::text
       from public.content_reports where workspace_id = tst.get('ws')::uuid
      order by created_at, kind, reason $$,
  $$ values
       ('ai_response', 'harmful', tst.get('int'), tst.get('ws'), '00000000-0000-0000-0000-0000000000a1'),
       ('ai_response', 'offensive', null, tst.get('ws'), '00000000-0000-0000-0000-0000000000a1'),
       ('published_page', 'spam', tst.get('pub'), tst.get('ws'), null) $$,
  'se guardan las tres denuncias con su página, espacio y autor'
);

-- Al despublicar, el enlace deja de servir para denunciar.
delete from public.share_links where page_id = tst.get('pub')::uuid;
set local role anon;
select throws_ok(
  $$ select public.report_content('published_page', 'spam', null, tst.get('token')) $$,
  'P0001', 'invalid_share_link', 'un enlace despublicado ya no admite denuncias'
);
reset role;

select * from finish();
rollback;
