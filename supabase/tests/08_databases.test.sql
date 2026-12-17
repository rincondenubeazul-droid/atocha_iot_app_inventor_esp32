-- Fase 3: bases de datos (creación, invariantes, validación de valores, relaciones,
-- cambio de tipo y consulta con filtros y orden).
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test'),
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
create function tst.get(p_k text) returns uuid language sql as $$ select v::uuid from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;
create function tst.rows(p_filter jsonb, p_sorts jsonb default null, p_search text default null)
returns text language sql as $$
  select string_agg(r ->> 'title', ',' order by o)
    from jsonb_array_elements(
           public.query_database_rows(tst.get('db'), p_filter, p_sorts, p_search) -> 'rows')
         with ordinality as x(r, o)
$$;
grant execute on function tst.rows(jsonb, jsonb, text) to public;
create function tst.cond(p_prop text, p_op text, p_value jsonb default null) returns jsonb
language sql as $$
  select jsonb_build_object('op', 'and', 'conditions',
           jsonb_build_array(jsonb_build_object('property', tst.get(p_prop), 'op', p_op, 'value', p_value)))
$$;
grant execute on function tst.cond(text, text, jsonb) to public;

-- ---------- crear una BD ----------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1', 'ana@example.test');
insert into tst.vals values ('ws', public.create_workspace('Datos')::text);
insert into tst.vals values ('db', public.create_database(tst.get('ws'), null, false, 'a0', 'Tareas', 'Nombre', 'Tabla')::text);

select is((select kind::text from public.pages where id = tst.get('db')), 'database', 'create_database creates a database page');
select is((select count(*)::int from public.database_properties where database_id = tst.get('db') and type = 'title'), 1,
          'the database has a title property');
select is((select count(*)::int from public.database_views where database_id = tst.get('db')), 1,
          'the database has a default view');
select is((select created_by from public.database_views where database_id = tst.get('db')),
          '00000000-0000-0000-0000-0000000000a1'::uuid, 'the view records its creator');

-- Una BD sin propiedad título ni vista no se puede confirmar.
select throws_ok($$
  set constraints all immediate;
  insert into public.pages (workspace_id, kind, title, position) values (tst.get('ws'), 'database', 'Mal', 'b0');
$$, 'P0001', 'invalid_database', 'a database needs a title property and a view');
set constraints all deferred;

select throws_ok($$ select public.create_database(tst.get('ws'), tst.get('db'), false, 'a1', 'Dentro', 'Nombre', 'Tabla') $$,
  'P0001', 'invalid_parent', 'a database row cannot be a database');

-- ---------- propiedades ----------
insert into public.database_properties (database_id, name, type, config, position) values
  (tst.get('db'), 'Notas', 'text', '{}', 'a1'),
  (tst.get('db'), 'Puntos', 'number', '{"format":"number"}', 'a2'),
  (tst.get('db'), 'Estado', 'select',
   '{"options":[{"id":"todo","name":"Por hacer","color":"gray"},{"id":"done","name":"Hecho","color":"green"}]}', 'a3'),
  (tst.get('db'), 'Fecha', 'date', '{}', 'a4'),
  (tst.get('db'), 'Lista', 'checkbox', '{}', 'a5');
insert into tst.vals select 'p_' || name, id::text from public.database_properties where database_id = tst.get('db');

select throws_ok($$ insert into public.database_properties (database_id, name, type, config, position)
                    values (tst.get('db'), 'Mal', 'select', '{"options":[{"id":"x","name":"X","color":"neon"}]}', 'a6') $$,
  'P0001', 'invalid_property_config', 'select colors come from the palette');
select throws_ok($$ insert into public.database_properties (database_id, name, type, config, position)
                    values (tst.get('db'), 'Mal', 'text', '{"options":[]}', 'a6') $$,
  'P0001', 'invalid_property_config', 'unknown config keys are rejected');
select throws_ok($$ insert into public.database_properties (database_id, name, type, config, position)
                    values (tst.get('db'), 'Rel', 'relation', jsonb_build_object('target_database_id', tst.get('p_Notas')), 'a6') $$,
  'P0001', 'invalid_property_config', 'a relation must target a database');
select throws_ok($$ insert into public.database_properties (database_id, name, type, position)
                    values (tst.get('db'), 'Otro título', 'title', 'a6') $$,
  '23505', null, 'only one title property per database');
select throws_ok($$ update public.database_properties set type = 'text' where id = tst.get('p_Estado') $$,
  '42501', null, 'the type only changes through change_property_type');
select lives_ok($$ delete from public.database_properties where id = tst.get('p_Nombre') $$,
  'deleting the title property is a no-op under RLS');
select is((select count(*)::int from public.database_properties where id = tst.get('p_Nombre')), 1,
          'the title property is still there');

-- ---------- filas y valores ----------
insert into public.pages (workspace_id, parent_id, title, position, properties) values
  (tst.get('ws'), tst.get('db'), 'Comprar pan', 'a0',
   jsonb_build_object(tst.get('p_Puntos'), 3, tst.get('p_Estado'), 'todo', tst.get('p_Fecha'), '{"start":"2027-01-10","end":null}'::jsonb, tst.get('p_Notas'), 'Integral')),
  (tst.get('ws'), tst.get('db'), 'Llamar a Beto', 'a1',
   jsonb_build_object(tst.get('p_Puntos'), 8, tst.get('p_Estado'), 'done', tst.get('p_Lista'), true, tst.get('p_Fecha'), '{"start":"2027-02-01","end":"2027-02-03"}'::jsonb)),
  (tst.get('ws'), tst.get('db'), 'Árbol de Navidad', 'a2',
   jsonb_build_object(tst.get('p_Puntos'), 5.5, tst.get('p_Notas'), '100% natural'));
insert into tst.vals select 'r_' || split_part(title, ' ', 1), id::text from public.pages where database_id = tst.get('db');

select is((select database_id from public.pages where id = tst.get('r_Comprar')), tst.get('db'), 'rows belong to the database');
select throws_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Estado'), '"nope"') $$,
  'P0001', 'invalid_property_value', 'select values must be existing options');
select throws_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Fecha'), '{"start":"2027-02-30"}') $$,
  'P0001', 'invalid_property_value', 'dates must be real');
select throws_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Fecha'), '{"start":"2027-02-10","end":"2027-02-01"}') $$,
  'P0001', 'invalid_property_value', 'the end date cannot be before the start');
select throws_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Puntos'), '"diez"') $$,
  'P0001', 'invalid_property_value', 'numbers must be numbers');
select lives_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Lista'), 'false') $$,
  'set_row_property sets one value');
select is((select properties -> tst.get('p_Puntos')::text from public.pages where id = tst.get('r_Comprar')), '3'::jsonb,
          'other values are kept');
select lives_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Lista'), null) $$,
  'set_row_property with null clears the value');
select ok((select not (properties ? tst.get('p_Lista')::text) from public.pages where id = tst.get('r_Comprar')),
          'the cleared key is removed');

-- ---------- consulta: filtros, orden, búsqueda, rango y paginación ----------
select is(tst.rows(null), 'Comprar pan,Llamar a Beto,Árbol de Navidad', 'no filter: rows by position');
select is(tst.rows(tst.cond('p_Puntos', 'gt', '4')), 'Llamar a Beto,Árbol de Navidad', 'number gt');
select is(tst.rows(tst.cond('p_Puntos', 'lte', '3')), 'Comprar pan', 'number lte');
select is(tst.rows(tst.cond('p_Estado', 'eq', '"done"')), 'Llamar a Beto', 'select eq');
select is(tst.rows(tst.cond('p_Estado', 'neq', '"done"')), 'Comprar pan,Árbol de Navidad', 'select neq keeps empty values');
select is(tst.rows(tst.cond('p_Estado', 'is_empty')), 'Árbol de Navidad', 'is_empty');
select is(tst.rows(tst.cond('p_Lista', 'eq', 'true')), 'Llamar a Beto', 'checkbox eq true');
select is(tst.rows(tst.cond('p_Lista', 'eq', 'false')), 'Comprar pan,Árbol de Navidad', 'checkbox eq false includes unset');
select is(tst.rows(tst.cond('p_Fecha', 'before', '"2027-01-31"')), 'Comprar pan', 'date before');
select is(tst.rows(tst.cond('p_Notas', 'contains', '"100%"')), 'Árbol de Navidad', 'LIKE wildcards in the value are literal');
select is(tst.rows(tst.cond('p_Notas', 'contains', '"%"')), 'Árbol de Navidad', 'a bare % does not match everything');
select is(tst.rows(tst.cond('p_Nombre', 'contains', '"arbol"')), 'Árbol de Navidad', 'title contains ignores accents and case');
select is(tst.rows(tst.cond('p_Notas', 'contains', $$"x' or 1=1 --"$$)), null, 'values are escaped literals');
select is(tst.rows(tst.cond('p_Puntos', 'gt', '"1; drop table public.pages"')), 'Comprar pan,Llamar a Beto,Árbol de Navidad',
          'a condition with a value of the wrong type is ignored');
select is(tst.rows(jsonb_build_object('op', 'and', 'conditions',
            jsonb_build_array(jsonb_build_object('property', 'r.title); --', 'op', 'eq', 'value', 'x')))),
          'Comprar pan,Llamar a Beto,Árbol de Navidad', 'unknown properties are ignored');
select is(tst.rows(jsonb_build_object('op', 'or', 'conditions', jsonb_build_array(
            jsonb_build_object('property', tst.get('p_Estado'), 'op', 'eq', 'value', 'done'),
            jsonb_build_object('property', tst.get('p_Puntos'), 'op', 'lt', 'value', 4)))),
          'Comprar pan,Llamar a Beto', 'or combines conditions');
select is(tst.rows(null, jsonb_build_array(jsonb_build_object('property', tst.get('p_Puntos'), 'direction', 'desc'))),
          'Llamar a Beto,Árbol de Navidad,Comprar pan', 'sort by number desc');
select is(tst.rows(null, jsonb_build_array(jsonb_build_object('property', tst.get('p_Estado'), 'direction', 'asc'))),
          'Comprar pan,Llamar a Beto,Árbol de Navidad', 'sort by select follows option order, empty last');
select is(tst.rows(null, null, 'beto'), 'Llamar a Beto', 'search by title');
select is((select string_agg(r ->> 'title', ',')
             from jsonb_array_elements(public.query_database_rows(tst.get('db'), null, null, null,
                    tst.get('p_Fecha'), '2027-02-02', '2027-02-28') -> 'rows') r),
          'Llamar a Beto', 'date range overlaps multi-day values');
select is((public.query_database_rows(tst.get('db'), p_offset => 0, p_limit => 2) ->> 'next_offset')::int, 2,
          'next_offset when there are more rows');
select is((public.query_database_rows(tst.get('db'), p_offset => 2, p_limit => 2) -> 'rows' -> 0 ->> 'title'),
          'Árbol de Navidad', 'second page');
select is((public.query_database_rows(tst.get('db'), p_offset => 0, p_limit => 2) ->> 'total')::int, 3, 'total count');
select throws_ok($$ select public.query_database_rows(tst.get('db'), p_limit => 5000) $$,
  'P0001', 'invalid_query', 'the page size is bounded');

-- ---------- relaciones ----------
insert into tst.vals values ('db2', public.create_database(tst.get('ws'), null, false, 'a1', 'Personas', 'Nombre', 'Tabla')::text);
insert into public.pages (workspace_id, parent_id, title, position) values
  (tst.get('ws'), tst.get('db2'), 'Beto', 'a0'), (tst.get('ws'), tst.get('db2'), 'Carla', 'a1');
insert into tst.vals select 'person_' || title, id::text from public.pages where database_id = tst.get('db2');
insert into public.database_properties (database_id, name, type, config, position)
values (tst.get('db'), 'Personas', 'relation', jsonb_build_object('target_database_id', tst.get('db2')), 'a7');
insert into tst.vals select 'p_Rel', id::text from public.database_properties where database_id = tst.get('db') and type = 'relation';

select lives_ok($$ select public.set_row_relations(tst.get('r_Llamar'), tst.get('p_Rel'),
                         array[tst.get('person_Beto'), tst.get('person_Carla')]) $$, 'set_row_relations adds targets');
select throws_ok($$ select public.set_row_relations(tst.get('r_Llamar'), tst.get('p_Rel'), array[tst.get('r_Comprar')]) $$,
  'P0001', 'invalid_relation', 'targets must be rows of the target database');
select lives_ok($$ select public.set_row_relations(tst.get('r_Llamar'), tst.get('p_Rel'), array[tst.get('person_Beto')]) $$,
  'set_row_relations replaces targets');
select is((select count(*)::int from public.page_relations where from_page_id = tst.get('r_Llamar')), 1, 'old targets removed');
select is(tst.rows(tst.cond('p_Rel', 'contains', to_jsonb(tst.get('person_Beto')::text))), 'Llamar a Beto', 'relation contains');
select is(tst.rows(tst.cond('p_Rel', 'is_empty')), 'Comprar pan,Árbol de Navidad', 'relation is_empty');
select is((select r -> 'relations' -> tst.get('p_Rel')::text -> 0 ->> 'title'
             from jsonb_array_elements(public.query_database_rows(tst.get('db')) -> 'rows') r
            where r ->> 'title' = 'Llamar a Beto'), 'Beto', 'rows include related titles');

-- ---------- opciones de select y cambio de tipo ----------
update public.database_properties
   set config = '{"options":[{"id":"todo","name":"Por hacer","color":"gray"}]}'
 where id = tst.get('p_Estado');
select ok((select not (properties ? tst.get('p_Estado')::text) from public.pages where id = tst.get('r_Llamar')),
          'removing an option clears the values that used it');

select lives_ok($$ select public.change_property_type(tst.get('p_Notas'), 'select') $$, 'text → select');
select is((select jsonb_array_length(config -> 'options') from public.database_properties where id = tst.get('p_Notas')), 2,
          'one option per distinct text');
select is((select o ->> 'name' from public.database_properties dp, jsonb_array_elements(dp.config -> 'options') o
            where dp.id = tst.get('p_Notas') and o ->> 'id' = (select properties ->> tst.get('p_Notas')::text
                                                                 from public.pages where id = tst.get('r_Comprar'))),
          'Integral', 'values point to the new options');
select lives_ok($$ select public.change_property_type(tst.get('p_Puntos'), 'text') $$, 'number → text');
select is((select properties -> tst.get('p_Puntos')::text from public.pages where id = tst.get('r_Árbol')), '"5.5"'::jsonb,
          'numbers become text');
select lives_ok($$ select public.change_property_type(tst.get('p_Puntos'), 'number') $$, 'text → number');
select is((select properties -> tst.get('p_Puntos')::text from public.pages where id = tst.get('r_Llamar')), '8'::jsonb,
          'numeric text becomes a number');
select throws_ok($$ select public.change_property_type(tst.get('p_Nombre'), 'text') $$,
  'P0001', 'invalid_property_type', 'the title property keeps its type');

-- ---------- vistas ----------
select throws_ok($$ insert into public.database_views (database_id, name, type, config, position)
                    values (tst.get('db'), 'Mal', 'board', '{"sql":"drop"}', 'a1') $$,
  'P0001', 'invalid_view_config', 'unknown view config keys are rejected');
insert into public.database_views (database_id, name, type, config, position)
values (tst.get('db'), 'Tablero', 'board', jsonb_build_object('group_by', tst.get('p_Estado')), 'a1');
select lives_ok($$ delete from public.database_views where database_id = tst.get('db') and name = 'Tablero' $$,
  'a view can be deleted when others remain');
delete from public.database_views where database_id = tst.get('db');
select is((select count(*)::int from public.database_views where database_id = tst.get('db')), 1,
          'the last view cannot be deleted');

-- ---------- usuario ajeno ----------
select tst.login('00000000-0000-0000-0000-0000000000c3', 'carla@example.test');
select throws_ok($$ select public.query_database_rows(tst.get('db')) $$,
  'P0001', 'page_not_found', 'outsiders cannot query the database');
select throws_ok($$ select public.set_row_property(tst.get('r_Comprar'), tst.get('p_Lista'), 'true') $$,
  'P0001', 'page_not_found', 'outsiders cannot change values');
select throws_ok($$ select public.change_property_type(tst.get('p_Estado'), 'text') $$,
  'P0001', 'property_not_found', 'outsiders cannot change property types');
select throws_ok($$ select public.set_row_relations(tst.get('r_Comprar'), tst.get('p_Rel'), array[tst.get('person_Beto')]) $$,
  'P0001', 'page_not_found', 'outsiders cannot change relations');
select is((select count(*)::int from public.database_properties where database_id = tst.get('db')), 0,
          'outsiders do not see properties');

-- ---------- anónimo ----------
set local role anon;
select throws_ok($$ select public.query_database_rows(tst.get('db')) $$, '42501', null, 'anon cannot query databases');

select * from finish();
rollback;
