-- Fase 4: invitados por email, enlaces, publicación en la web, imágenes públicas y
-- comentarios (privilegios, validación, reacciones y lectura con autores).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test', '{"full_name": "Beto"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla@example.test', '{"full_name": "Carla"}'),
  ('00000000-0000-0000-0000-0000000000d4', 'dani@example.test', '{"full_name": "Dani"}'),
  ('00000000-0000-0000-0000-0000000000e5', 'eva@example.test', '{"full_name": "Eva"}');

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
create function tst.txt(p_k text) returns text language sql as $$ select v from tst.vals where k = p_k $$;
grant execute on function tst.txt(text) to public;

-- ana: propietaria con Raíz > Hija > Nieta; beto, carla y eva serán invitados; dani es ajeno
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('ws', public.create_workspace('Compartir')::text);
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Raíz', 'a0');
insert into tst.vals select 'root', id::text from public.pages where title = 'Raíz';
insert into public.pages (workspace_id, parent_id, title, position) values (tst.get('ws'), tst.get('root'), 'Hija', 'a0');
insert into tst.vals select 'child', id::text from public.pages where title = 'Hija';
insert into public.pages (workspace_id, parent_id, title, position) values (tst.get('ws'), tst.get('child'), 'Nieta', 'a0');
insert into tst.vals select 'grandchild', id::text from public.pages where title = 'Nieta';
insert into public.pages (workspace_id, title, position) values (tst.get('ws'), 'Otra', 'a1');
insert into tst.vals select 'other', id::text from public.pages where title = 'Otra';

-- ---------- invitar por email ----------
select is(public.share_page_with_email(tst.get('root'), 'BETO@example.test', 'view') ->> 'name', 'Beto',
          'inviting by email is case-insensitive and returns the name');
select is((select access from public.page_members where page_id = tst.get('root')
            and user_id = '00000000-0000-0000-0000-0000000000b2'), 'view'::public.page_access,
          'the guest gets the chosen access');
select throws_ok($$ select public.share_page_with_email(tst.get('root'), 'nadie@example.test', 'view') $$,
                 'P0001', 'user_not_found', 'unknown emails are reported');
select throws_ok($$ select public.share_page_with_email(tst.get('root'), 'ana@example.test', 'view') $$,
                 'P0001', 'cannot_share_with_self', 'cannot invite yourself');
select throws_ok($$ select public.share_page_with_email(tst.get('root'), 'carla@example.test', 'full_access') $$,
                 'P0001', 'invalid_access', 'guests cannot get full access');
select lives_ok($$ select public.share_page_with_email(tst.get('root'), 'carla@example.test', 'comment') $$,
                'a second guest with comment access');
select throws_ok($$ insert into public.page_members (page_id, user_id, access)
                   values (tst.get('other'), '00000000-0000-0000-0000-0000000000d4', 'view') $$,
                 '42501', null, 'guests are only added through the RPC');
select throws_ok($$ update public.page_members set access = 'full_access'
                   where page_id = tst.get('root') and user_id = '00000000-0000-0000-0000-0000000000b2' $$,
                 '23514', null, 'a guest can never be upgraded to full access');

-- límite de invitados del plan
reset role;
update public.plan_limits set max_guests = 2 where plan = 'free';
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.share_page_with_email(tst.get('other'), 'dani@example.test', 'view') $$,
                 'P0001', 'plan_limit_guests', 'a third guest exceeds the plan');
select lives_ok($$ select public.share_page_with_email(tst.get('other'), 'beto@example.test', 'edit') $$,
                'an existing guest does not count again');

-- lista para el diálogo de compartir
select is(jsonb_array_length(public.list_page_shares(tst.get('root')) -> 'guests'), 2,
          'the owner lists the guests of a page');
select ok(public.list_page_shares(tst.get('root')) -> 'guests'
          @> '[{"email": "beto@example.test", "name": "Beto", "access": "view", "via_link": false}]',
          'with their name, email and access');

-- los invitados ven el subárbol y nada más
select tst.login('00000000-0000-0000-0000-0000000000b2');
select set_eq($$ select title from public.pages $$, array['Raíz', 'Hija', 'Nieta', 'Otra'],
              'beto sees both shared subtrees');
select throws_ok($$ select public.list_page_shares(tst.get('root')) $$, 'P0001', 'page_not_found',
                 'guests cannot manage sharing');
select throws_ok($$ select public.share_page_with_email(tst.get('root'), 'dani@example.test', 'view') $$,
                 'P0001', 'page_not_found', 'guests cannot invite others');
select tst.login('00000000-0000-0000-0000-0000000000d4');
select is((select count(*)::int from public.pages), 0, 'dani sees nothing');

-- ---------- enlaces ----------
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into public.share_links (page_id, access) values (tst.get('child'), 'edit');
insert into tst.vals select 'edit_link', token from public.share_links where page_id = tst.get('child');
select ok(tst.txt('edit_link') ~ '^[A-Za-z0-9_-]{43}$', 'the database generates a base64url token');
select is((select created_by from public.share_links where page_id = tst.get('child')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'created_by is the caller');
select throws_ok($$ insert into public.share_links (page_id, token) values (tst.get('child'), repeat('x', 43)) $$,
                 '42501', null, 'clients cannot choose the token');
select throws_ok($$ insert into public.share_links (page_id, access) values (tst.get('child'), 'full_access') $$,
                 '23514', null, 'links never give full access');
insert into public.share_links (page_id, access, allow_anonymous) values (tst.get('root'), 'view', true);
insert into tst.vals select 'public_link', token from public.share_links where page_id = tst.get('root') and allow_anonymous;
select throws_ok($$ insert into public.share_links (page_id, access, allow_anonymous) values (tst.get('root'), 'view', true) $$,
                 '23505', null, 'one web publication per page');
select is(jsonb_array_length(public.list_page_shares(tst.get('root')) -> 'links'), 1, 'links are listed');

-- canjear: eva (nueva) recibe edit en Hija; el límite (2) ya está lleno
select tst.login('00000000-0000-0000-0000-0000000000e5');
select throws_ok($$ select public.redeem_share_link(tst.txt('edit_link')) $$, 'P0001', 'plan_limit_guests',
                 'redeeming also respects the guest limit');
reset role;
update public.plan_limits set max_guests = 10 where plan = 'free';
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000e5');
select is(public.redeem_share_link(tst.txt('edit_link')), tst.get('child'), 'redeeming returns the page');
select is((select access from public.page_members where user_id = '00000000-0000-0000-0000-0000000000e5'),
          'edit'::public.page_access, 'the link grants its access');
select is(public.redeem_share_link(tst.txt('public_link')), tst.get('root'),
          'a public link can be opened');
select is((select count(*)::int from public.page_members where user_id = '00000000-0000-0000-0000-0000000000e5'), 1,
          'but it does not create a guest');
select throws_ok($$ select public.redeem_share_link('no-existe') $$, 'P0001', 'invalid_share_link',
                 'unknown tokens are rejected');
select tst.login('00000000-0000-0000-0000-0000000000a1');
delete from public.share_links where page_id = tst.get('child');
reset role;
select is((select count(*)::int from public.page_members where user_id = '00000000-0000-0000-0000-0000000000e5'), 0,
          'revoking a link removes the access it granted');
set local role authenticated;

-- ---------- página publicada ----------
reset role;
set local role anon;
select is(public.get_shared_page(tst.txt('public_link')) -> 'children' -> 0 ->> 'title', 'Hija',
          'the published page lists its subpages');
select is(public.get_shared_page(tst.txt('public_link'), tst.get('grandchild')) -> 'ancestors',
          jsonb_build_array(jsonb_build_object('id', tst.get('root'), 'title', 'Raíz', 'icon', null),
                            jsonb_build_object('id', tst.get('child'), 'title', 'Hija', 'icon', null)),
          'subpages carry the path from the published root');
select ok(public.get_shared_page(tst.txt('public_link'), tst.get('other')) is null,
          'pages outside the published subtree stay hidden');
select throws_ok($$ select public.get_shared_file(tst.txt('public_link'), gen_random_uuid()) $$,
                 '42501', null, 'anon cannot resolve file paths');

reset role;
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals select 'file', file_id::text
  from public.create_file_upload(tst.get('child'), 'foto.png', 'image/png', 100);
insert into tst.vals select 'other_file', file_id::text
  from public.create_file_upload(tst.get('other'), 'otra.png', 'image/png', 100);
reset role;
update public.files set uploaded_at = now();
set local role service_role;
select is(public.get_shared_file(tst.txt('public_link'), tst.get('file')),
          (select object_path from public.files where id = tst.get('file')),
          'images of published pages can be signed by the server');
select ok(public.get_shared_file(tst.txt('public_link'), tst.get('other_file')) is null,
          'images of other pages cannot');

-- ---------- comentarios ----------
reset role;
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('thread', public.create_comment_thread(tst.get('root'), '[{"text": "¿Revisamos esto?"}]')::text);
select is((select created_by from public.comment_threads where id = tst.get('thread')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'the thread author is the caller');
select is((select author_id from public.comments where thread_id = tst.get('thread')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'the comment author is the caller');
select throws_ok($$ select public.create_comment_thread(tst.get('root'), '[{"text": "   "}]') $$,
                 'P0001', 'invalid_comment', 'blank comments are rejected');
select throws_ok($$ select public.create_comment_thread(tst.get('root'), '[{"text": "a", "html": "<b>"}]') $$,
                 'P0001', 'invalid_comment', 'unexpected keys are rejected');
select throws_ok($$ select public.create_comment_thread(tst.get('root'), jsonb_build_array(jsonb_build_object('text', repeat('a', 10001)))) $$,
                 'P0001', 'invalid_comment', 'long comments are rejected');
select throws_ok($$ insert into public.comments (thread_id, page_id, body, author_id)
                   values (tst.get('thread'), tst.get('root'), '[{"text": "x"}]', '00000000-0000-0000-0000-0000000000b2') $$,
                 '42501', null, 'the author cannot be chosen');
select throws_ok($$ insert into public.comments (thread_id, page_id, body)
                   values (tst.get('thread'), tst.get('other'), '[{"text": "x"}]') $$,
                 'P0001', 'invalid_comment', 'a comment must belong to its thread''s page');

-- beto (view) lee pero no comenta; carla (comment) responde, reacciona y resuelve
select tst.login('00000000-0000-0000-0000-0000000000b2');
select is(jsonb_array_length(public.list_page_comments(tst.get('root'))), 1, 'view guests read comments');
select throws_ok($$ select public.create_comment_thread(tst.get('root'), '[{"text": "hola"}]') $$,
                 'P0001', 'comment_not_allowed', 'view guests cannot comment');
select tst.login('00000000-0000-0000-0000-0000000000c3');
insert into public.comments (thread_id, page_id, body) values (tst.get('thread'), tst.get('root'), '[{"text": "Sí"}]');
insert into tst.vals select 'reply', id::text from public.comments where body = '[{"text": "Sí"}]';
insert into public.comment_reactions (comment_id, emoji) values (tst.get('reply'), '👍');
select throws_ok($$ insert into public.comment_reactions (comment_id, emoji) values (tst.get('reply'), '💩') $$,
                 'P0001', 'invalid_reaction', 'only the offered reactions are accepted');
select throws_ok($$ update public.comments set page_id = tst.get('other') where id = tst.get('reply') $$,
                 '42501', null, 'comments cannot be moved to another page');
update public.comments set body = '[{"text": "Sí, mañana"}]' where id = tst.get('reply');
update public.comment_threads set resolved_at = '2000-01-01' where id = tst.get('thread');
select ok((select resolved_at > now() - interval '1 minute' from public.comment_threads where id = tst.get('thread')),
          'the resolution time is set by the database');
select is((select resolved_by from public.comment_threads where id = tst.get('thread')),
          '00000000-0000-0000-0000-0000000000c3'::uuid, 'resolved_by is the caller');

-- En una transacción now() no avanza: se adelanta la respuesta una hora para que
-- el orden sea fijo (queda primera) y conste como editada.
reset role;
update public.comments set created_at = now() - interval '1 hour' where id = tst.get('reply');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('listing', public.list_page_comments(tst.get('root'))::text);
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 0 ->> 'author_name'), 'Carla',
          'comments carry the author name');
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 0 ->> 'edited')::boolean, true,
          'edited comments are flagged');
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 1 ->> 'edited')::boolean, false,
          'unedited comments are not');
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 1 ->> 'mine')::boolean, true,
          'own comments are marked');
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 0 -> 'reactions' -> 0 ->> 'count')::int, 1,
          'reactions are counted');
select is((tst.txt('listing')::jsonb -> 0 -> 'comments' -> 0 -> 'reactions' -> 0 ->> 'mine')::boolean, false,
          'and marked when they are mine');
select is((tst.txt('listing')::jsonb -> 0 ->> 'resolved_by'), 'Carla', 'the resolver is named');
select ok(tst.txt('listing') !~ 'carla@example', 'comment listings do not expose emails');

select tst.login('00000000-0000-0000-0000-0000000000d4');
select throws_ok($$ select public.list_page_comments(tst.get('root')) $$, 'P0001', 'page_not_found',
                 'outsiders cannot read comments');

-- borrar todos los comentarios elimina el hilo
select tst.login('00000000-0000-0000-0000-0000000000b2');
delete from public.comments where id = tst.get('reply');
select tst.login('00000000-0000-0000-0000-0000000000c3');
delete from public.comments where id = tst.get('reply');
reset role;
select is((select count(*)::int from public.comment_threads where id = tst.get('thread')), 1,
          'others cannot delete a comment, its author can; the thread stays');
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
delete from public.comments where thread_id = tst.get('thread');
reset role;
select is((select count(*)::int from public.comment_threads where id = tst.get('thread')), 0,
          'a thread without comments is removed');

select * from finish();
rollback;
