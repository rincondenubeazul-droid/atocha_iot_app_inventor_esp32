-- =============================================================================
-- Fase 3: bases de datos.
--   1. Validación de la configuración de propiedades y vistas, y de los valores
--      de las filas (opciones de select, fechas reales).
--   2. Invariantes: toda base de datos tiene una propiedad título y al menos una
--      vista; la propiedad título no se borra; el tipo solo cambia por RPC.
--   3. RPC: create_database, set_row_property, set_row_relations,
--      change_property_type y query_database_rows (filtros y orden con lista
--      blanca de operadores por tipo y literales escapados con format('%L')).
--   4. Relaciones validadas (origen y destino en las bases de datos correctas) y
--      aviso por Realtime (solo ids) al cambiarlas.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Validación
-- -----------------------------------------------------------------------------

create function private.select_colors() returns text[]
language sql immutable set search_path = '' as $$
  select array['default', 'gray', 'brown', 'orange', 'yellow', 'green', 'blue', 'purple', 'pink', 'red']
$$;

-- Fecha ISO (YYYY-MM-DD, con hora opcional) que además es una fecha real.
create function private.is_iso_date(p_value text) returns boolean
language plpgsql stable set search_path = '' as $$
begin
  if p_value is null
     or p_value !~ '^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})?)?$' then
    return false;
  end if;
  perform left(p_value, 10)::date;
  if char_length(p_value) > 10 then
    perform p_value::timestamptz;
  end if;
  return true;
exception when others then
  return false;
end $$;

create function private.date_start(p_value jsonb) returns date
language sql stable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'object' then left(p_value ->> 'start', 10)::date end
$$;

create function private.date_end(p_value jsonb) returns date
language sql stable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'object'
              then coalesce(left(p_value ->> 'end', 10)::date, left(p_value ->> 'start', 10)::date) end
$$;

create function private.validate_property_config() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg     jsonb := new.config;
  v_allowed text[];
  v_target  record;
begin
  new.name := btrim(new.name);
  if new.name = '' then
    raise exception 'invalid_property_config' using errcode = 'P0001';
  end if;

  v_allowed := case new.type
    when 'select'   then array['options']
    when 'number'   then array['format']
    when 'date'     then array['include_time']
    when 'relation' then array['target_database_id']
    else array[]::text[]
  end;
  if exists (select 1 from jsonb_object_keys(v_cfg) k where k <> all (v_allowed)) then
    raise exception 'invalid_property_config' using errcode = 'P0001';
  end if;

  if new.type = 'select' then
    v_cfg := jsonb_build_object('options', coalesce(v_cfg -> 'options', '[]'::jsonb));
    if jsonb_typeof(v_cfg -> 'options') <> 'array'
       or jsonb_array_length(v_cfg -> 'options') > 100
       or exists (
         select 1 from jsonb_array_elements(v_cfg -> 'options') o
          where jsonb_typeof(o) <> 'object'
             or jsonb_typeof(o -> 'id') <> 'string'
             or char_length(o ->> 'id') not between 1 and 64
             or jsonb_typeof(o -> 'name') <> 'string'
             or char_length(btrim(o ->> 'name')) not between 1 and 100
             or coalesce(o ->> 'color', '') <> all (private.select_colors())
             or exists (select 1 from jsonb_object_keys(o) k where k not in ('id', 'name', 'color')))
       or (select count(distinct o ->> 'id') from jsonb_array_elements(v_cfg -> 'options') o)
          <> jsonb_array_length(v_cfg -> 'options') then
      raise exception 'invalid_property_config' using errcode = 'P0001';
    end if;
  elsif new.type = 'number' then
    if v_cfg ? 'format' and coalesce(v_cfg ->> 'format', '') not in ('number', 'percent', 'eur', 'usd') then
      raise exception 'invalid_property_config' using errcode = 'P0001';
    end if;
  elsif new.type = 'date' then
    if v_cfg ? 'include_time' and jsonb_typeof(v_cfg -> 'include_time') <> 'boolean' then
      raise exception 'invalid_property_config' using errcode = 'P0001';
    end if;
  elsif new.type = 'relation' then
    if coalesce(v_cfg ->> 'target_database_id', '')
       !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'invalid_property_config' using errcode = 'P0001';
    end if;
    select p.kind, p.workspace_id into v_target
      from public.pages p where p.id = (v_cfg ->> 'target_database_id')::uuid;
    if not found or v_target.kind <> 'database' or v_target.workspace_id <> new.workspace_id then
      raise exception 'invalid_property_config' using errcode = 'P0001';
    end if;
  end if;

  if octet_length(v_cfg::text) > 32768 then
    raise exception 'invalid_property_config' using errcode = 'P0001';
  end if;
  new.config := v_cfg;
  return new;
end $$;
-- Se ejecuta después de database_properties_check (que fija workspace_id): orden alfabético.
create trigger database_properties_validate before insert or update on public.database_properties
  for each row execute function private.validate_property_config();

-- Al quitar opciones de un select o cambiar el destino de una relación, se limpian los valores.
create function private.database_properties_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.type = 'select' and new.type = 'select' and old.config is distinct from new.config then
    update public.pages p
       set properties = p.properties - new.id::text
     where p.database_id = new.database_id
       and p.properties ? new.id::text
       and not exists (select 1 from jsonb_array_elements(new.config -> 'options') o
                        where o ->> 'id' = p.properties ->> new.id::text);
  end if;
  if old.type = 'relation' and new.type = 'relation'
     and old.config ->> 'target_database_id' is distinct from new.config ->> 'target_database_id' then
    delete from public.page_relations where property_id = new.id;
  end if;
  return null;
end $$;
create trigger database_properties_after_update after update on public.database_properties
  for each row execute function private.database_properties_after_update();

-- Valores de las filas: además del tipo JSON, las opciones de select deben existir y
-- las fechas deben ser reales (y el final no anterior al inicio).
create or replace function private.validate_row_properties() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_key   text;
  v_value jsonb;
  v_prop  record;
  v_ok    boolean;
begin
  if new.database_id is null then
    return new;
  end if;
  if octet_length(new.properties::text) > 262144 then
    raise exception 'invalid_property_value' using errcode = 'P0001';
  end if;
  for v_key, v_value in select key, value from jsonb_each(new.properties) loop
    select dp.type, dp.config into v_prop
      from public.database_properties dp
     where dp.database_id = new.database_id and dp.id::text = v_key;
    if not found then
      raise exception 'invalid_property_value' using errcode = 'P0001';
    end if;
    if jsonb_typeof(v_value) = 'null' then
      continue;
    end if;
    v_ok := case v_prop.type
      when 'text'     then jsonb_typeof(v_value) = 'string' and char_length(v_value #>> '{}') <= 20000
      when 'number'   then jsonb_typeof(v_value) = 'number'
      when 'select'   then jsonb_typeof(v_value) = 'string'
                           and exists (select 1 from jsonb_array_elements(v_prop.config -> 'options') o
                                        where o ->> 'id' = v_value #>> '{}')
      when 'checkbox' then jsonb_typeof(v_value) = 'boolean'
      when 'date'     then jsonb_typeof(v_value) = 'object'
                           and not exists (select 1 from jsonb_object_keys(v_value) k
                                            where k not in ('start', 'end'))
                           and jsonb_typeof(v_value -> 'start') = 'string'
                           and private.is_iso_date(v_value ->> 'start')
                           and (coalesce(jsonb_typeof(v_value -> 'end'), 'null') = 'null'
                                or (jsonb_typeof(v_value -> 'end') = 'string'
                                    and private.is_iso_date(v_value ->> 'end')
                                    and left(v_value ->> 'end', 10) >= left(v_value ->> 'start', 10)))
      else false  -- title y relation no se guardan aquí
    end;
    if not v_ok then
      raise exception 'invalid_property_value' using errcode = 'P0001';
    end if;
  end loop;
  return new;
end $$;

-- Configuración de las vistas: forma básica y tamaño. La consulta solo acepta lo
-- que está en su lista blanca, así que aquí basta con impedir basura.
create function private.validate_view_config() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_cfg jsonb := new.config;
begin
  new.name := btrim(new.name);
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  end if;
  if new.name = ''
     or octet_length(v_cfg::text) > 32768
     or exists (select 1 from jsonb_object_keys(v_cfg) k
                 where k not in ('filter', 'sorts', 'group_by', 'date_property',
                                 'hidden_properties', 'widths'))
     or (v_cfg ? 'filter' and jsonb_typeof(v_cfg -> 'filter') not in ('object', 'null'))
     or (jsonb_typeof(v_cfg -> 'filter') = 'object'
         and (coalesce(v_cfg -> 'filter' ->> 'op', '') not in ('and', 'or')
              or jsonb_typeof(v_cfg -> 'filter' -> 'conditions') <> 'array'
              or jsonb_array_length(v_cfg -> 'filter' -> 'conditions') > 20))
     or (v_cfg ? 'sorts' and (jsonb_typeof(v_cfg -> 'sorts') <> 'array'
                              or jsonb_array_length(v_cfg -> 'sorts') > 5))
     or (v_cfg ? 'group_by' and jsonb_typeof(v_cfg -> 'group_by') not in ('string', 'null'))
     or (v_cfg ? 'date_property' and jsonb_typeof(v_cfg -> 'date_property') not in ('string', 'null'))
     or (v_cfg ? 'hidden_properties' and jsonb_typeof(v_cfg -> 'hidden_properties') <> 'array')
     or (v_cfg ? 'widths' and jsonb_typeof(v_cfg -> 'widths') <> 'object') then
    raise exception 'invalid_view_config' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger database_views_validate before insert or update on public.database_views
  for each row execute function private.validate_view_config();

-- Relaciones: la fila de origen pertenece a la BD de la propiedad y la de destino a
-- la BD configurada como destino.
create function private.page_relations_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_prop record;
begin
  select dp.type, dp.database_id, (dp.config ->> 'target_database_id')::uuid as target
    into v_prop
    from public.database_properties dp where dp.id = new.property_id;
  if not found or v_prop.type <> 'relation'
     or not exists (select 1 from public.pages p
                     where p.id = new.from_page_id and p.database_id = v_prop.database_id)
     or not exists (select 1 from public.pages p
                     where p.id = new.to_page_id and p.database_id = v_prop.target) then
    raise exception 'invalid_relation' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger page_relations_before_insert before insert on public.page_relations
  for each row execute function private.page_relations_before_insert();

create function private.broadcast_relation_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.page_relations := coalesce(new, old);
  v_db  uuid;
begin
  select p.database_id into v_db from public.pages p where p.id = v_row.from_page_id;
  if v_db is not null then
    perform realtime.send(jsonb_build_object('id', v_row.from_page_id, 'op', 'UPDATE'),
                          'row_changed', 'db:' || v_db, true);
  end if;
  return null;
end $$;
create trigger page_relations_broadcast after insert or delete on public.page_relations
  for each row execute function private.broadcast_relation_change();

-- -----------------------------------------------------------------------------
-- 2. Invariantes y privilegios
-- -----------------------------------------------------------------------------

-- Una base de datos nace con su propiedad título y una vista (create_database lo hace
-- en la misma transacción). Comprobado al confirmar la transacción.
create function private.assert_database_complete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.pages p where p.id = new.id)
     and (not exists (select 1 from public.database_properties dp
                       where dp.database_id = new.id and dp.type = 'title')
          or not exists (select 1 from public.database_views dv where dv.database_id = new.id)) then
    raise exception 'invalid_database' using errcode = 'P0001';
  end if;
  return null;
end $$;
create constraint trigger pages_database_complete after insert on public.pages
  deferrable initially deferred
  for each row when (new.kind = 'database')
  execute function private.assert_database_complete();

-- Las filas de una BD no pueden ser bases de datos (no hay BD dentro de BD como fila).
create function private.pages_database_kind_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'database' and new.database_id is not null then
    raise exception 'invalid_parent' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger pages_zz_database_kind before insert or update of parent_id on public.pages
  for each row execute function private.pages_database_kind_check();

-- El tipo de una propiedad solo cambia con change_property_type (convierte valores).
revoke insert, update on public.database_properties from authenticated;
grant insert (id, database_id, name, type, config, position) on public.database_properties to authenticated;
grant update (name, config, position) on public.database_properties to authenticated;

revoke insert, update on public.database_views from authenticated;
grant insert (id, database_id, name, type, config, position) on public.database_views to authenticated;
grant update (name, type, config, position) on public.database_views to authenticated;

drop policy db_props_write on public.database_properties;
create policy db_props_insert on public.database_properties for insert to authenticated
  with check (private.page_access_by_id(database_id) >= 'edit');
create policy db_props_update on public.database_properties for update to authenticated
  using (private.page_access_by_id(database_id) >= 'edit')
  with check (private.page_access_by_id(database_id) >= 'edit');
-- La propiedad título no se borra (al borrar la BD se va en cascada, sin pasar por RLS).
create policy db_props_delete on public.database_properties for delete to authenticated
  using (type <> 'title' and private.page_access_by_id(database_id) >= 'edit');

drop policy db_views_write on public.database_views;
create policy db_views_insert on public.database_views for insert to authenticated
  with check (private.page_access_by_id(database_id) >= 'edit');
create policy db_views_update on public.database_views for update to authenticated
  using (private.page_access_by_id(database_id) >= 'edit')
  with check (private.page_access_by_id(database_id) >= 'edit');
-- Siempre queda al menos una vista.
create policy db_views_delete on public.database_views for delete to authenticated
  using (private.page_access_by_id(database_id) >= 'edit'
         and exists (select 1 from public.database_views v
                      where v.database_id = database_views.database_id and v.id <> database_views.id));

-- -----------------------------------------------------------------------------
-- 3. RPC
-- -----------------------------------------------------------------------------

-- Crea una BD (página completa o incrustada) con su propiedad título y una vista de
-- tabla. security invoker: los INSERT pasan por RLS y por el límite del plan.
create function public.create_database(
  p_workspace_id   uuid,
  p_parent_id      uuid,
  p_private        boolean,
  p_position       text,
  p_title          text,
  p_title_property text,
  p_view_name      text,
  p_inline         boolean default false
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  if p_parent_id is not null
     and exists (select 1 from public.pages p where p.id = p_parent_id and p.kind = 'database') then
    raise exception 'invalid_parent' using errcode = 'P0001';
  end if;
  insert into public.pages (id, workspace_id, parent_id, private_owner_id, kind, title, position, is_inline)
  values (v_id, p_workspace_id, p_parent_id,
          case when p_parent_id is null and coalesce(p_private, false) then auth.uid() end,
          'database', coalesce(p_title, ''), p_position, coalesce(p_inline, false));
  insert into public.database_properties (database_id, name, type, position)
  values (v_id, p_title_property, 'title', 'a0');
  insert into public.database_views (database_id, name, type, position)
  values (v_id, p_view_name, 'table', 'a0');
  return v_id;
end $$;

-- Cambia el valor de una propiedad de una fila sin pisar las demás (null = vaciar).
create function public.set_row_property(p_row_id uuid, p_property_id uuid, p_value jsonb)
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update public.pages p
     set properties = case
           when p_value is null or jsonb_typeof(p_value) = 'null' then p.properties - p_property_id::text
           else jsonb_set(p.properties, array[p_property_id::text], p_value)
         end
   where p.id = p_row_id and p.database_id is not null and p.archived_at is null;
  if not found then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
end $$;

-- Sustituye los destinos de una propiedad de relación en una fila.
create function public.set_row_relations(p_row_id uuid, p_property_id uuid, p_target_ids uuid[])
returns void
language plpgsql security invoker set search_path = '' as $$
begin
  if coalesce(cardinality(p_target_ids), 0) > 100 then
    raise exception 'invalid_relation' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pages p
                  where p.id = p_row_id and p.database_id is not null and p.archived_at is null
                    and private.page_access(p.workspace_id, p.path, p.private_owner_id) >= 'edit') then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  delete from public.page_relations r
   where r.property_id = p_property_id and r.from_page_id = p_row_id
     and r.to_page_id <> all (coalesce(p_target_ids, '{}'));
  insert into public.page_relations (property_id, from_page_id, to_page_id)
  select p_property_id, p_row_id, t from unnest(coalesce(p_target_ids, '{}')) t
  on conflict do nothing;
end $$;

-- Texto de un valor (para convertir entre tipos).
create function private.property_value_text(p_type public.property_type, p_config jsonb, p_value jsonb)
returns text
language sql stable set search_path = '' as $$
  select case
    when p_value is null or jsonb_typeof(p_value) = 'null' then null
    when p_type = 'select' then (select o ->> 'name' from jsonb_array_elements(p_config -> 'options') o
                                  where o ->> 'id' = p_value #>> '{}' limit 1)
    when p_type = 'date' then p_value ->> 'start'
    when p_type = 'checkbox' then case when p_value = 'true'::jsonb then 'true' end
    else p_value #>> '{}'
  end
$$;

-- Cambia el tipo de una propiedad convirtiendo los valores en la misma transacción.
-- No convierte a/desde título ni a relación (una relación necesita un destino).
create function public.change_property_type(p_property_id uuid, p_type public.property_type)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_prop    public.database_properties;
  v_key     text;
  v_options jsonb := '[]'::jsonb;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select * into v_prop from public.database_properties dp where dp.id = p_property_id for update;
  if not found or coalesce(private.page_access_by_id(v_prop.database_id) < 'edit', true) then
    raise exception 'property_not_found' using errcode = 'P0001';
  end if;
  if v_prop.type = 'title' or p_type in ('title', 'relation') then
    raise exception 'invalid_property_type' using errcode = 'P0001';
  end if;
  if v_prop.type = p_type then
    return;
  end if;
  v_key := p_property_id::text;

  if v_prop.type = 'relation' then
    delete from public.page_relations where property_id = p_property_id;
  end if;

  -- Para select: una opción por cada texto distinto (máx. 100), con colores en ciclo.
  if p_type = 'select' then
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', gen_random_uuid()::text,
             'name', t.name,
             'color', (private.select_colors())[1 + (t.n % 9)])), '[]'::jsonb)
      into v_options
      from (select x.name, row_number() over (order by x.name) as n
              from (select distinct left(btrim(private.property_value_text(v_prop.type, v_prop.config,
                                                 p.properties -> v_key)), 100) as name
                      from public.pages p
                     where p.database_id = v_prop.database_id and p.properties ? v_key) x
             where x.name is not null and x.name <> ''
             order by x.name
             limit 100) t;
  end if;

  update public.database_properties
     set type = p_type,
         config = case when p_type = 'select' then jsonb_build_object('options', v_options)
                       else '{}'::jsonb end
   where id = p_property_id;

  update public.pages p
     set properties = case when c.value is null then p.properties - v_key
                           else jsonb_set(p.properties, array[v_key], c.value) end
    from (
      select r.id,
             case p_type
               when 'text' then to_jsonb(left(t.txt, 20000))
               when 'number' then case
                 when v_prop.type = 'checkbox' then to_jsonb(case when t.txt = 'true' then 1 else 0 end)
                 when btrim(t.txt) ~ '^-?\d{1,15}([.,]\d{1,10})?$'
                   then to_jsonb(replace(btrim(t.txt), ',', '.')::numeric) end
               when 'select' then (select to_jsonb(o ->> 'id') from jsonb_array_elements(v_options) o
                                    where o ->> 'name' = left(btrim(t.txt), 100) limit 1)
               when 'checkbox' then case
                 when v_prop.type = 'number' then to_jsonb(t.txt::numeric <> 0)
                 else to_jsonb(lower(btrim(coalesce(t.txt, ''))) in ('true', 'sí', 'si', 'yes', 'x', '1', '✓')) end
               when 'date' then case
                 when private.is_iso_date(btrim(t.txt))
                   then jsonb_build_object('start', btrim(t.txt), 'end', null) end
             end as value
        from public.pages r
        cross join lateral (select private.property_value_text(v_prop.type, v_prop.config,
                                                               r.properties -> v_key) as txt) t
       where r.database_id = v_prop.database_id and r.properties ? v_key
    ) c
   where p.id = c.id;

  -- Las condiciones de filtro sobre esta propiedad ya no tienen sentido con el nuevo tipo.
  update public.database_views v
     set config = jsonb_set(v.config, '{filter,conditions}',
                            coalesce((select jsonb_agg(c) from jsonb_array_elements(v.config -> 'filter' -> 'conditions') c
                                       where c ->> 'property' <> v_key), '[]'::jsonb))
   where v.database_id = v_prop.database_id
     and jsonb_typeof(v.config -> 'filter') = 'object'
     and exists (select 1 from jsonb_array_elements(v.config -> 'filter' -> 'conditions') c
                  where c ->> 'property' = v_key);
end $$;

-- SQL de una condición de filtro sobre la fila `r`, o null si no es válida (se ignora).
-- Solo operadores de la lista blanca; los valores entran como literales con %L.
create function private.filter_condition_sql(p_props jsonb, p_cond jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare
  v_prop  text := p_cond ->> 'property';
  v_op    text := p_cond ->> 'op';
  v_val   jsonb := p_cond -> 'value';
  v_type  text;
  v_expr  text;
  v_txt   text;
  v_date  text;
begin
  if jsonb_typeof(p_cond) <> 'object' or v_prop is null or not (p_props ? v_prop) then
    return null;
  end if;
  v_type := p_props -> v_prop ->> 'type';

  if v_op in ('is_empty', 'is_not_empty') then
    v_expr := case v_type
      when 'title'    then 'coalesce(r.title, '''') = '''''
      when 'text'     then format('coalesce(r.properties ->> %L, '''') = ''''', v_prop)
      when 'relation' then format('not exists (select 1 from public.page_relations pr join public.pages t on t.id = pr.to_page_id and t.archived_at is null where pr.property_id = %L and pr.from_page_id = r.id)', v_prop)
      when 'checkbox' then format('coalesce((r.properties ->> %L)::boolean, false) = false', v_prop)
      else format('r.properties ->> %L is null', v_prop)
    end;
    return case when v_op = 'is_empty' then v_expr else 'not (' || v_expr || ')' end;
  end if;

  if v_type in ('title', 'text') then
    if jsonb_typeof(v_val) <> 'string' then
      return null;
    end if;
    v_expr := case when v_type = 'title' then 'r.title' else format('(r.properties ->> %L)', v_prop) end;
    v_expr := format('lower(private.immutable_unaccent(coalesce(%s, '''')))', v_expr);
    v_txt := lower(private.immutable_unaccent(v_val #>> '{}'));
    -- Escapa los comodines de LIKE del valor.
    v_txt := replace(replace(replace(v_txt, '\', '\\'), '%', '\%'), '_', '\_');
    return case v_op
      when 'contains'     then format('%s like %L', v_expr, '%' || v_txt || '%')
      when 'not_contains' then format('%s not like %L', v_expr, '%' || v_txt || '%')
      when 'starts_with'  then format('%s like %L', v_expr, v_txt || '%')
      when 'ends_with'    then format('%s like %L', v_expr, '%' || v_txt)
      when 'eq'           then format('%s = %L', v_expr, lower(private.immutable_unaccent(v_val #>> '{}')))
      when 'neq'          then format('%s <> %L', v_expr, lower(private.immutable_unaccent(v_val #>> '{}')))
    end;
  elsif v_type = 'number' then
    if jsonb_typeof(v_val) <> 'number' then
      return null;
    end if;
    v_expr := format('(r.properties ->> %L)::numeric', v_prop);
    return case v_op
      when 'eq'  then format('%s = %L::numeric', v_expr, v_val #>> '{}')
      when 'neq' then format('%s is distinct from %L::numeric', v_expr, v_val #>> '{}')
      when 'lt'  then format('%s < %L::numeric', v_expr, v_val #>> '{}')
      when 'lte' then format('%s <= %L::numeric', v_expr, v_val #>> '{}')
      when 'gt'  then format('%s > %L::numeric', v_expr, v_val #>> '{}')
      when 'gte' then format('%s >= %L::numeric', v_expr, v_val #>> '{}')
    end;
  elsif v_type = 'select' then
    if jsonb_typeof(v_val) <> 'string' then
      return null;
    end if;
    return case v_op
      when 'eq'  then format('r.properties ->> %L = %L', v_prop, v_val #>> '{}')
      when 'neq' then format('r.properties ->> %L is distinct from %L', v_prop, v_val #>> '{}')
    end;
  elsif v_type = 'checkbox' then
    if v_op <> 'eq' or jsonb_typeof(v_val) <> 'boolean' then
      return null;
    end if;
    return format('coalesce((r.properties ->> %L)::boolean, false) = %L::boolean', v_prop, v_val #>> '{}');
  elsif v_type = 'date' then
    if jsonb_typeof(v_val) <> 'string' then
      return null;
    end if;
    if v_val #>> '{}' = 'today' then
      v_date := 'current_date';
    elsif private.is_iso_date(v_val #>> '{}') and char_length(v_val #>> '{}') = 10 then
      v_date := format('%L::date', v_val #>> '{}');
    else
      return null;
    end if;
    v_expr := format('private.date_start(r.properties -> %L)', v_prop);
    return case v_op
      when 'eq'           then format('%s = %s', v_expr, v_date)
      when 'before'       then format('%s < %s', v_expr, v_date)
      when 'after'        then format('%s > %s', v_expr, v_date)
      when 'on_or_before' then format('%s <= %s', v_expr, v_date)
      when 'on_or_after'  then format('%s >= %s', v_expr, v_date)
    end;
  elsif v_type = 'relation' then
    if v_op <> 'contains' or jsonb_typeof(v_val) <> 'string'
       or (v_val #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      return null;
    end if;
    return format('exists (select 1 from public.page_relations pr where pr.property_id = %L and pr.from_page_id = r.id and pr.to_page_id = %L)',
                  v_prop, v_val #>> '{}');
  end if;
  return null;
end $$;

-- Expresión de orden para una propiedad (null si no es válida).
create function private.sort_expression_sql(p_props jsonb, p_sort jsonb) returns text
language sql stable set search_path = '' as $$
  select case when jsonb_typeof(p_sort) = 'object' and p_props ? (p_sort ->> 'property') then
    (case p_props -> (p_sort ->> 'property') ->> 'type'
       when 'title'    then 'lower(r.title)'
       when 'text'     then format('lower(r.properties ->> %L)', p_sort ->> 'property')
       when 'number'   then format('(r.properties ->> %L)::numeric', p_sort ->> 'property')
       when 'checkbox' then format('coalesce((r.properties ->> %L)::boolean, false)', p_sort ->> 'property')
       when 'date'     then format('private.date_start(r.properties -> %L)', p_sort ->> 'property')
       -- select: por el orden de las opciones en la configuración
       when 'select'   then format('array_position(%L::text[], r.properties ->> %L)',
                                   (select coalesce(array_agg(o ->> 'id'), '{}')
                                      from jsonb_array_elements(p_props -> (p_sort ->> 'property') -> 'config' -> 'options') o)::text,
                                   p_sort ->> 'property')
       when 'relation' then format('(select count(*) from public.page_relations pr where pr.property_id = %L and pr.from_page_id = r.id)',
                                   p_sort ->> 'property')
     end)
    || case when p_sort ->> 'direction' = 'desc' then ' desc nulls last' else ' asc nulls last' end
  end
$$;

-- Filas de una BD con filtros, orden, búsqueda por título y rango de fechas
-- (calendario). security invoker: RLS decide qué filas y qué destinos se ven.
-- Paginación por desplazamiento (p_offset), suficiente para los límites del MVP.
create function public.query_database_rows(
  p_database_id   uuid,
  p_filter        jsonb default null,
  p_sorts         jsonb default null,
  p_search        text default null,
  p_date_property uuid default null,
  p_date_from     date default null,
  p_date_to       date default null,
  p_offset        integer default 0,
  p_limit         integer default 100
) returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare
  v_props  jsonb;
  v_parts  text[] := '{}'::text[];
  v_clause text;
  v_cond   jsonb;
  v_sort   jsonb;
  v_order  text[] := '{}'::text[];
  v_where  text := '';
  v_rows   jsonb;
  v_total  bigint;
begin
  if p_limit is null or p_limit not between 1 and 1000 or p_offset is null or p_offset < 0
     or char_length(coalesce(p_search, '')) > 200 then
    raise exception 'invalid_query' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pages p where p.id = p_database_id and p.kind = 'database') then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_object_agg(dp.id::text, jsonb_build_object('type', dp.type, 'config', dp.config)), '{}')
    into v_props
    from public.database_properties dp where dp.database_id = p_database_id;

  if jsonb_typeof(p_filter) = 'object' and jsonb_typeof(p_filter -> 'conditions') = 'array' then
    for v_cond in select value from jsonb_array_elements(p_filter -> 'conditions') limit 20 loop
      v_clause := private.filter_condition_sql(v_props, v_cond);
      if v_clause is not null then
        v_parts := v_parts || ('(' || v_clause || ')');
      end if;
    end loop;
    if cardinality(v_parts) > 0 then
      v_where := ' and (' || array_to_string(v_parts,
                   case when p_filter ->> 'op' = 'or' then ' or ' else ' and ' end) || ')';
    end if;
  end if;

  if coalesce(btrim(p_search), '') <> '' then
    v_where := v_where || format(
      ' and lower(private.immutable_unaccent(r.title)) like %L',
      '%' || replace(replace(replace(lower(private.immutable_unaccent(btrim(p_search))), '\', '\\'), '%', '\%'), '_', '\_') || '%');
  end if;

  if p_date_property is not null and v_props -> p_date_property::text ->> 'type' = 'date'
     and p_date_from is not null and p_date_to is not null then
    v_where := v_where || format(
      ' and private.date_start(r.properties -> %1$L) <= %3$L::date and private.date_end(r.properties -> %1$L) >= %2$L::date',
      p_date_property::text, p_date_from, p_date_to);
  end if;

  if jsonb_typeof(p_sorts) = 'array' then
    for v_sort in select value from jsonb_array_elements(p_sorts) limit 5 loop
      v_clause := private.sort_expression_sql(v_props, v_sort);
      if v_clause is not null then
        v_order := v_order || v_clause;
      end if;
    end loop;
  end if;
  v_order := v_order || array['r.position', 'r.id'];

  execute format($q$
    select coalesce(jsonb_agg(s.row_json order by s.ord), '[]'::jsonb), max(s.total)
      from (
        select jsonb_build_object(
                 'id', r.id, 'title', r.title, 'icon', r.icon, 'properties', r.properties,
                 'position', r.position, 'created_at', r.created_at, 'updated_at', r.updated_at,
                 'relations', coalesce((
                   select jsonb_object_agg(x.property_id, x.targets)
                     from (select pr.property_id,
                                  jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'icon', t.icon)
                                            order by t.title, t.id) as targets
                             from public.page_relations pr
                             join public.pages t on t.id = pr.to_page_id and t.archived_at is null
                            where pr.from_page_id = r.id
                            group by pr.property_id) x), '{}'::jsonb)
               ) as row_json,
               row_number() over (order by %1$s) as ord,
               count(*) over () as total
          from public.pages r
         where r.database_id = %2$L and r.archived_at is null %3$s
         order by %1$s
         offset %4$s limit %5$s
      ) s
  $q$, array_to_string(v_order, ', '), p_database_id, v_where, p_offset, p_limit)
  into v_rows, v_total;

  return jsonb_build_object(
    'rows', v_rows,
    'total', coalesce(v_total, 0),
    'next_offset', case when p_offset + p_limit < coalesce(v_total, 0) then p_offset + p_limit end);
end $$;

-- -----------------------------------------------------------------------------
-- 4. Privilegios de las funciones
-- -----------------------------------------------------------------------------
revoke all on function public.create_database(uuid, uuid, boolean, text, text, text, text, boolean) from public, anon;
revoke all on function public.set_row_property(uuid, uuid, jsonb) from public, anon;
revoke all on function public.set_row_relations(uuid, uuid, uuid[]) from public, anon;
revoke all on function public.change_property_type(uuid, public.property_type) from public, anon;
revoke all on function public.query_database_rows(uuid, jsonb, jsonb, text, uuid, date, date, integer, integer) from public, anon;
grant execute on function public.create_database(uuid, uuid, boolean, text, text, text, text, boolean) to authenticated;
grant execute on function public.set_row_property(uuid, uuid, jsonb) to authenticated;
grant execute on function public.set_row_relations(uuid, uuid, uuid[]) to authenticated;
grant execute on function public.change_property_type(uuid, public.property_type) to authenticated;
grant execute on function public.query_database_rows(uuid, jsonb, jsonb, text, uuid, date, date, integer, integer) to authenticated;

-- Helpers nuevos del esquema private (el grant global de la migración inicial no
-- alcanza a las funciones creadas después): solo authenticated (los usa la consulta,
-- que es security invoker) y service_role.
revoke execute on function private.select_colors(), private.is_iso_date(text),
  private.date_start(jsonb), private.date_end(jsonb), private.filter_condition_sql(jsonb, jsonb),
  private.sort_expression_sql(jsonb, jsonb),
  private.property_value_text(public.property_type, jsonb, jsonb)
  from public, anon;
grant execute on function private.select_colors() to authenticated, service_role;
grant execute on function private.is_iso_date(text) to authenticated, service_role;
grant execute on function private.date_start(jsonb) to authenticated, service_role;
grant execute on function private.date_end(jsonb) to authenticated, service_role;
grant execute on function private.filter_condition_sql(jsonb, jsonb) to authenticated, service_role;
grant execute on function private.sort_expression_sql(jsonb, jsonb) to authenticated, service_role;
grant execute on function private.property_value_text(public.property_type, jsonb, jsonb) to authenticated, service_role;
