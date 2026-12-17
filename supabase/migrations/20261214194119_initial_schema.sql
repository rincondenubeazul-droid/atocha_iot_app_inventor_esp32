-- =============================================================================
-- Migración inicial: esquema del MVP.
-- Origen: borrador validado de la Fase 0 (docs/fase-0/schema.sql) con los ajustes
-- de la Fase 1 (páginas privadas solo para miembros, bucket de Storage,
-- aceptación legal en el alta, slug automático e invitaciones solo por RPC).
--
-- Principios:
--   * RLS activado en TODAS las tablas de `public`, en esta misma migración.
--   * Lecturas: por RLS. Mutaciones sensibles: por RPC `security definer` con
--     comprobaciones explícitas y `search_path = ''`.
--   * Helpers de permisos en el esquema `private` (no expuesto por la API).
--   * Columnas de sistema protegidas con privilegios por columna + triggers.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0. Extensiones y esquemas
-- -----------------------------------------------------------------------------
create extension if not exists pgcrypto with schema extensions;  -- digest()
create extension if not exists citext   with schema extensions;
create extension if not exists unaccent with schema extensions;
create extension if not exists pg_trgm  with schema extensions;
create extension if not exists vector   with schema extensions;  -- pgvector (Fase 5)

create schema if not exists private;
revoke all on schema private from public;
-- Las políticas RLS se evalúan con el rol del usuario, que necesita USAGE para
-- poder invocar los helpers. `private` no está en los esquemas expuestos por la API.
grant usage on schema private to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 1. Tipos
-- -----------------------------------------------------------------------------
create type public.workspace_role as enum ('owner', 'admin', 'member');
-- El ORDEN importa: se comparan con >= ('view' < 'comment' < 'edit' < 'full_access').
create type public.page_access as enum ('view', 'comment', 'edit', 'full_access');
create type public.page_kind as enum ('page', 'database');
create type public.property_type as enum ('title', 'text', 'number', 'select', 'date', 'checkbox', 'relation');
create type public.view_type as enum ('table', 'board', 'calendar');
create type public.plan_tier as enum ('free', 'pro');
create type public.subscription_status as enum (
  'incomplete', 'incomplete_expired', 'trialing', 'active',
  'past_due', 'canceled', 'unpaid', 'paused'
);
create type public.ai_feature as enum ('summarize', 'rewrite', 'continue', 'chat', 'embed');
create type public.data_request_type as enum ('export', 'deletion');
create type public.data_request_status as enum ('pending', 'processing', 'completed', 'failed', 'cancelled');

-- -----------------------------------------------------------------------------
-- 2. Utilidades genéricas
-- -----------------------------------------------------------------------------
create function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- unaccent() no es IMMUTABLE; este envoltorio permite usarlo en índices.
create function private.immutable_unaccent(text) returns text
language sql immutable parallel safe strict set search_path = '' as $$
  select extensions.unaccent('extensions.unaccent'::regdictionary, $1)
$$;

-- -----------------------------------------------------------------------------
-- 3. Planes y límites (fuente de verdad de los límites; la app los lee de aquí)
-- -----------------------------------------------------------------------------
create table public.plan_limits (
  plan                  public.plan_tier primary key,
  max_pages             integer,          -- null = ilimitado (incluye filas de BD)
  max_members           integer,          -- null = ilimitado
  max_guests            integer,
  ai_credits_per_month  integer not null,  -- 1 crédito = 0,001 USD de coste real de API
  max_file_bytes        bigint  not null,
  updated_at            timestamptz not null default now()
);
-- Valores por defecto aprobados en la Fase 0 (ajustables con una migración).
insert into public.plan_limits (plan, max_pages, max_members, max_guests, ai_credits_per_month, max_file_bytes) values
  ('free', 300,  3,    10,  300,  5 * 1024 * 1024),
  ('pro',  null, null, 100, 6000, 100 * 1024 * 1024);

-- -----------------------------------------------------------------------------
-- 4. Perfiles
-- -----------------------------------------------------------------------------
create table public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  email         extensions.citext not null,
  display_name  text check (char_length(display_name) <= 100),
  avatar_url    text check (char_length(avatar_url) <= 2048),
  locale        text not null default 'es' check (locale ~ '^[a-z]{2}(-[A-Z]{2})?$'),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- Alta automática del perfil al registrarse (email o Google).
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.profiles (id, email, display_name, avatar_url, locale)
  values (
    new.id,
    new.email,
    left(nullif(btrim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name')), ''), 100),
    case when v_meta ->> 'avatar_url' ~ '^https://' then left(v_meta ->> 'avatar_url', 2048) end,
    case when v_meta ->> 'locale' ~ '^[a-z]{2}(-[A-Z]{2})?$' then v_meta ->> 'locale' else 'es' end
  );
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- El email del perfil sigue al de auth.users (cambio de email confirmado).
create function private.handle_user_email_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.email is distinct from old.email then
    update public.profiles set email = new.email where id = new.id;
  end if;
  return new;
end $$;
create trigger on_auth_user_email_changed after update of email on auth.users
  for each row execute function private.handle_user_email_change();

-- Historial de aceptación de documentos legales (RGPD: demostrar consentimiento).
create table public.legal_acceptances (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users (id) on delete cascade,
  document     text not null check (document in ('terms', 'privacy')),
  version      text not null check (char_length(version) <= 32),
  accepted_at  timestamptz not null default now()
);
create index legal_acceptances_user_idx on public.legal_acceptances (user_id);

-- Alta con email: el formulario envía las versiones aceptadas en los metadatos.
-- (Con Google, la aceptación se registra en el onboarding.)
create function private.record_signup_legal_acceptance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if v_meta ->> 'terms_version' ~ '^[0-9A-Za-z.-]{1,32}$' then
    insert into public.legal_acceptances (user_id, document, version)
    values (new.id, 'terms', v_meta ->> 'terms_version');
  end if;
  if v_meta ->> 'privacy_version' ~ '^[0-9A-Za-z.-]{1,32}$' then
    insert into public.legal_acceptances (user_id, document, version)
    values (new.id, 'privacy', v_meta ->> 'privacy_version');
  end if;
  return new;
end $$;
create trigger on_auth_user_created_legal after insert on auth.users
  for each row execute function private.record_signup_legal_acceptance();

-- -----------------------------------------------------------------------------
-- 5. Workspaces y miembros
-- -----------------------------------------------------------------------------
create table public.workspaces (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 100),
  slug        text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$'),
  icon        text check (char_length(icon) <= 2048),
  plan        public.plan_tier not null default 'free',  -- lo sincroniza el webhook de Stripe
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger workspaces_updated_at before update on public.workspaces
  for each row execute function private.set_updated_at();

create table public.workspace_members (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          public.workspace_role not null default 'member',
  created_at    timestamptz not null default now(),
  primary key (workspace_id, user_id)
);
create index workspace_members_user_idx on public.workspace_members (user_id);

create table public.workspace_invitations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  email         extensions.citext not null,
  role          public.workspace_role not null default 'member' check (role <> 'owner'),
  token_hash    bytea not null unique,  -- sha256 del token enviado por email (de un solo uso)
  invited_by    uuid references auth.users (id) on delete set null,
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_at   timestamptz,
  created_at    timestamptz not null default now()
);
create unique index workspace_invitations_pending_uidx
  on public.workspace_invitations (workspace_id, email) where accepted_at is null;

-- -----------------------------------------------------------------------------
-- 6. Páginas (árbol) — una base de datos ES una página con kind = 'database';
--    sus filas son páginas hijas (database_id apunta a ella).
-- -----------------------------------------------------------------------------
create table public.pages (
  id                uuid primary key default gen_random_uuid(),
  workspace_id      uuid not null references public.workspaces (id) on delete cascade,
  parent_id         uuid references public.pages (id) on delete cascade,
  -- Mantenidas por trigger (no editables por el cliente):
  database_id       uuid references public.pages (id) on delete cascade,  -- != null ⇒ es fila de BD
  path              uuid[] not null default '{}',  -- ancestros desde la raíz hasta sí misma (incluida)
  -- Sección privada: != null ⇒ solo visible para ese usuario (y quien tenga permiso explícito).
  private_owner_id  uuid references auth.users (id) on delete cascade,
  kind              public.page_kind not null default 'page',
  title             text not null default '' check (char_length(title) <= 2000),
  icon              text check (char_length(icon) <= 2048),
  cover_url         text check (char_length(cover_url) <= 2048),
  -- Valores de propiedades (solo filas de BD): { "<property_id>": valor }.
  properties        jsonb not null default '{}'::jsonb check (jsonb_typeof(properties) = 'object'),
  position          text collate "C" not null,  -- índice fraccional (orden entre hermanos)
  is_inline         boolean not null default false,  -- BD incrustada dentro de una página
  created_by        uuid references auth.users (id) on delete set null,
  last_edited_by    uuid references auth.users (id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  archived_at       timestamptz,  -- papelera (se purga a los 30 días)
  archived_by       uuid references auth.users (id) on delete set null,
  constraint pages_not_own_parent check (parent_id is distinct from id)
);
create index pages_tree_idx      on public.pages (workspace_id, parent_id, position) where archived_at is null;
create index pages_path_gin      on public.pages using gin (path);
create index pages_database_idx  on public.pages (database_id, position) where database_id is not null;
create index pages_props_gin     on public.pages using gin (properties jsonb_path_ops) where database_id is not null;
create index pages_private_idx   on public.pages (private_owner_id) where private_owner_id is not null;
create index pages_title_trgm    on public.pages using gin (private.immutable_unaccent(title) extensions.gin_trgm_ops);
create index pages_archived_idx  on public.pages (archived_at) where archived_at is not null;

-- Calcula path / database_id / private_owner_id y bloquea cambios ilegales.
create function private.pages_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_parent record;
begin
  if tg_op = 'UPDATE' then
    if new.workspace_id <> old.workspace_id then
      raise exception 'pages.workspace_id is immutable' using errcode = '42501';
    end if;
    if new.kind <> old.kind then
      raise exception 'pages.kind is immutable' using errcode = '42501';
    end if;
    new.last_edited_by := coalesce(auth.uid(), new.last_edited_by);
    new.updated_at := now();
  else
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.last_edited_by := new.created_by;
  end if;

  if tg_op = 'UPDATE' and new.parent_id is not distinct from old.parent_id then
    -- Sin movimiento. Las actualizaciones en cascada (profundidad > 1, desde
    -- pages_after_update) traen path/private_owner_id ya calculados; las directas
    -- no pueden tocarlos (además de no tener privilegio de columna).
    if pg_trigger_depth() = 1 then
      new.path := old.path;
      new.database_id := old.database_id;
      if new.parent_id is not null then
        new.private_owner_id := old.private_owner_id;  -- solo la raíz elige sección
      elsif new.private_owner_id is not null and new.private_owner_id is distinct from old.private_owner_id
            and auth.uid() is not null and new.private_owner_id <> auth.uid() then
        raise exception 'private_owner_id must be the current user' using errcode = '42501';
      end if;
    end if;
  elsif new.parent_id is null then
    new.path := array[new.id];
    new.database_id := null;
    -- En la raíz el cliente elige sección: privada (= él mismo) o workspace (null).
    if new.private_owner_id is not null and auth.uid() is not null
       and new.private_owner_id <> auth.uid() then
      raise exception 'private_owner_id must be the current user' using errcode = '42501';
    end if;
  else
    select p.workspace_id, p.path, p.kind, p.private_owner_id
      into v_parent
      from public.pages p
     where p.id = new.parent_id;
    if not found then
      raise exception 'parent page not found' using errcode = '23503';
    end if;
    if v_parent.workspace_id <> new.workspace_id then
      raise exception 'parent belongs to another workspace' using errcode = '42501';
    end if;
    if new.id = any (v_parent.path) then
      raise exception 'moving a page inside itself is not allowed' using errcode = '42501';
    end if;
    new.path := v_parent.path || new.id;
    new.database_id := case when v_parent.kind = 'database' then new.parent_id end;
    new.private_owner_id := v_parent.private_owner_id;  -- la sección se hereda
  end if;

  if new.database_id is null and new.properties <> '{}'::jsonb then
    raise exception 'only database rows can have properties' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger pages_before_write before insert or update on public.pages
  for each row execute function private.pages_before_write();

-- Propaga a los descendientes: movimientos, cambio de sección y papelera.
create function private.pages_after_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if pg_trigger_depth() > 1 then
    return null;  -- las actualizaciones en cascada no vuelven a propagar
  end if;
  if new.path is distinct from old.path
     or new.private_owner_id is distinct from old.private_owner_id then
    update public.pages d
       set path = new.path || d.path[cardinality(old.path) + 1 :],
           private_owner_id = new.private_owner_id
     where d.path @> array[old.id] and d.id <> old.id;
  end if;
  if new.archived_at is distinct from old.archived_at then
    if new.archived_at is not null then          -- a la papelera con todo su subárbol
      update public.pages d
         set archived_at = new.archived_at, archived_by = new.archived_by
       where d.path @> array[new.id] and d.id <> new.id and d.archived_at is null;
    else                                          -- restaurar lo que se archivó a la vez
      update public.pages d
         set archived_at = null, archived_by = null
       where d.path @> array[new.id] and d.id <> new.id and d.archived_at = old.archived_at;
    end if;
  end if;
  return null;
end $$;
create trigger pages_after_update after update of parent_id, private_owner_id, archived_at on public.pages
  for each row execute function private.pages_after_update();

-- -----------------------------------------------------------------------------
-- 7. Permisos explícitos por página y enlaces para compartir
-- -----------------------------------------------------------------------------
create table public.share_links (
  id            uuid primary key default gen_random_uuid(),
  page_id       uuid not null references public.pages (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  -- Token de 32 bytes aleatorios (base64url). Se guarda en claro para poder volver
  -- a copiar el enlace; solo lo leen usuarios con full_access (RLS).
  token         text not null unique check (char_length(token) >= 43),
  -- 'view' + allow_anonymous = "publicar en la web" (sin login).
  -- 'comment' / 'edit' exigen login: al canjearlo se crea un page_members.
  access        public.page_access not null default 'view' check (access <> 'full_access'),
  allow_anonymous boolean not null default false check (not allow_anonymous or access = 'view'),
  expires_at    timestamptz,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index share_links_page_idx on public.share_links (page_id);

create table public.page_members (
  page_id        uuid not null references public.pages (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  access         public.page_access not null,
  -- Si vino de un enlace, revocar (borrar) el enlace revoca el acceso.
  share_link_id  uuid references public.share_links (id) on delete cascade,
  granted_by     uuid references auth.users (id) on delete set null,
  created_at     timestamptz not null default now(),
  primary key (page_id, user_id)
);
create index page_members_user_idx on public.page_members (user_id, page_id) include (access);

-- -----------------------------------------------------------------------------
-- 8. Permisos: helpers usados por RLS
-- -----------------------------------------------------------------------------
create function private.my_workspace_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.workspace_id from public.workspace_members m where m.user_id = auth.uid()
$$;

-- Páginas sobre las que el usuario tiene un permiso explícito (invitado o enlace).
create function private.my_granted_page_ids() returns uuid[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(pm.page_id), '{}') from public.page_members pm where pm.user_id = auth.uid()
$$;

create function private.workspace_role_of(p_workspace_id uuid) returns public.workspace_role
language sql stable security definer set search_path = '' as $$
  select m.role from public.workspace_members m
   where m.workspace_id = p_workspace_id and m.user_id = auth.uid()
$$;

-- Nivel de acceso efectivo del usuario actual sobre una página (null = ninguno).
--   * Miembro del workspace y página de workspace o privada propia → full_access (MVP)
--   * Si no: el máximo permiso explícito concedido sobre ella o un ancestro
create function private.page_access(p_workspace_id uuid, p_path uuid[], p_private_owner uuid)
returns public.page_access
language sql stable security definer set search_path = '' as $$
  select case
    when (p_private_owner is null or p_private_owner = auth.uid())
         and exists (select 1 from public.workspace_members m
                      where m.workspace_id = p_workspace_id and m.user_id = auth.uid())
      then 'full_access'::public.page_access
    else (
      select max(pm.access) from public.page_members pm
       where pm.user_id = auth.uid() and pm.page_id = any (p_path))
  end
$$;

create function private.page_access_by_id(p_page_id uuid) returns public.page_access
language sql stable security definer set search_path = '' as $$
  select private.page_access(p.workspace_id, p.path, p.private_owner_id)
    from public.pages p where p.id = p_page_id
$$;

-- Variante para el servidor de colaboración (conexión con secret key): recibe el uid.
create function private.page_access_for_user(p_user_id uuid, p_page_id uuid) returns public.page_access
language sql stable security definer set search_path = '' as $$
  select case
    when (p.private_owner_id is null or p.private_owner_id = p_user_id)
         and exists (select 1 from public.workspace_members m
                      where m.workspace_id = p.workspace_id and m.user_id = p_user_id)
      then 'full_access'::public.page_access
    else (select max(pm.access) from public.page_members pm
           where pm.user_id = p_user_id and pm.page_id = any (p.path))
  end
  from public.pages p where p.id = p_page_id and p.archived_at is null
$$;
revoke all on function private.page_access_for_user(uuid, uuid) from public, anon, authenticated;

-- workspace_id siempre se deriva de la página (no se confía en el cliente).
create function private.set_workspace_from_page() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.page_id is not null then
    select p.workspace_id into strict new.workspace_id from public.pages p where p.id = new.page_id;
  end if;
  return new;
end $$;
create trigger share_links_workspace before insert or update of page_id on public.share_links
  for each row execute function private.set_workspace_from_page();

-- -----------------------------------------------------------------------------
-- 9. Contenido de las páginas (separado para no cargarlo al listar el árbol)
-- -----------------------------------------------------------------------------
create table public.page_contents (
  page_id        uuid primary key references public.pages (id) on delete cascade,
  workspace_id   uuid not null references public.workspaces (id) on delete cascade,
  ydoc           bytea,                                -- estado Yjs: fuente de verdad desde la Fase 4
  blocks         jsonb not null default '[]'::jsonb,   -- snapshot BlockNote (derivado de ydoc desde la Fase 4)
  plain_text     text not null default '',             -- para búsqueda, IA y exportación
  search         tsvector,                             -- mantenido por trigger
  content_hash   text,                                 -- evita re-indexar si no cambió
  version        bigint not null default 0,
  updated_by     uuid references auth.users (id) on delete set null,
  updated_at     timestamptz not null default now(),
  check (jsonb_typeof(blocks) = 'array')
);
create index page_contents_search_gin on public.page_contents using gin (search);

create function private.page_contents_before_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.search := to_tsvector('simple'::regconfig, private.immutable_unaccent(left(new.plain_text, 500000)));
  new.content_hash := md5(new.plain_text);
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.version := old.version + 1;
  end if;
  new.updated_by := coalesce(auth.uid(), new.updated_by);
  return new;
end $$;
create trigger page_contents_before_write before insert or update on public.page_contents
  for each row execute function private.page_contents_before_write();

-- Cada página nace con su fila de contenido.
create function private.pages_after_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.page_contents (page_id, workspace_id) values (new.id, new.workspace_id);
  return null;
end $$;
create trigger pages_after_insert after insert on public.pages
  for each row execute function private.pages_after_insert();

-- -----------------------------------------------------------------------------
-- 10. Bases de datos: propiedades, relaciones y vistas
-- -----------------------------------------------------------------------------
create table public.database_properties (
  id            uuid primary key default gen_random_uuid(),
  database_id   uuid not null references public.pages (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 200),
  type          public.property_type not null,
  -- select:   {"options":[{"id":"…","name":"…","color":"gray"}]}
  -- number:   {"format":"number|percent|eur|usd"}
  -- date:     {"include_time":false}
  -- relation: {"target_database_id":"<uuid>"}
  config        jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  position      text collate "C" not null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index database_properties_db_idx on public.database_properties (database_id, position);
create unique index database_properties_one_title on public.database_properties (database_id) where type = 'title';
create trigger database_properties_updated_at before update on public.database_properties
  for each row execute function private.set_updated_at();

create function private.database_child_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_db record;
begin
  select p.kind, p.workspace_id into v_db from public.pages p where p.id = new.database_id;
  if not found or v_db.kind <> 'database' then
    raise exception 'database_id must reference a database page' using errcode = '23503';
  end if;
  new.workspace_id := v_db.workspace_id;
  return new;
end $$;
create trigger database_properties_check before insert or update of database_id on public.database_properties
  for each row execute function private.database_child_before_write();

-- Al borrar una propiedad se limpia su valor en todas las filas.
create function private.database_properties_after_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.pages
     set properties = properties - old.id::text
   where database_id = old.database_id and properties ? old.id::text;
  return null;
end $$;
create trigger database_properties_after_delete after delete on public.database_properties
  for each row execute function private.database_properties_after_delete();

-- Validación de tipos de los valores de las filas (defensa en profundidad; la app valida con Zod).
-- Codificación:  text → string · number → number · select → string (id de opción)
--                date → {"start":"YYYY-MM-DD[THH:MM…]","end":…|null} · checkbox → boolean
-- 'title' vive en pages.title y 'relation' en page_relations: nunca en properties.
create function private.validate_row_properties() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_key   text;
  v_value jsonb;
  v_type  public.property_type;
  v_ok    boolean;
begin
  if new.database_id is null then
    return new;
  end if;
  for v_key, v_value in select key, value from jsonb_each(new.properties) loop
    select dp.type into v_type
      from public.database_properties dp
     where dp.database_id = new.database_id and dp.id::text = v_key;
    if not found then
      raise exception 'unknown property %', v_key using errcode = '23514';
    end if;
    if jsonb_typeof(v_value) = 'null' then
      continue;
    end if;
    v_ok := case v_type
      when 'text'     then jsonb_typeof(v_value) = 'string' and char_length(v_value #>> '{}') <= 20000
      when 'number'   then jsonb_typeof(v_value) = 'number'
      when 'select'   then jsonb_typeof(v_value) = 'string'
      when 'checkbox' then jsonb_typeof(v_value) = 'boolean'
      when 'date'     then jsonb_typeof(v_value) = 'object'
                           and jsonb_typeof(v_value -> 'start') = 'string'
                           and (v_value ->> 'start') ~ '^\d{4}-\d{2}-\d{2}'
      else false  -- title y relation no se guardan aquí
    end;
    if not v_ok then
      raise exception 'invalid value for property % (%)', v_key, v_type using errcode = '23514';
    end if;
  end loop;
  return new;
end $$;
create trigger pages_validate_properties before insert or update of properties on public.pages
  for each row execute function private.validate_row_properties();

create table public.page_relations (
  property_id   uuid not null references public.database_properties (id) on delete cascade,
  from_page_id  uuid not null references public.pages (id) on delete cascade,
  to_page_id    uuid not null references public.pages (id) on delete cascade,
  created_at    timestamptz not null default now(),
  primary key (property_id, from_page_id, to_page_id)
);
create index page_relations_from_idx on public.page_relations (from_page_id);
create index page_relations_to_idx on public.page_relations (to_page_id);

create table public.database_views (
  id            uuid primary key default gen_random_uuid(),
  database_id   uuid not null references public.pages (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 200),
  type          public.view_type not null default 'table',
  -- {"filter":{"and":[{"property":"<id>","op":"eq","value":…}]},
  --  "sorts":[{"property":"<id>","direction":"asc"}],
  --  "group_by":"<id select>" (board), "date_property":"<id date>" (calendar),
  --  "hidden_properties":["<id>"], "widths":{"<id>":240}}
  config        jsonb not null default '{}'::jsonb check (jsonb_typeof(config) = 'object'),
  position      text collate "C" not null,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index database_views_db_idx on public.database_views (database_id, position);
create trigger database_views_updated_at before update on public.database_views
  for each row execute function private.set_updated_at();
create trigger database_views_check before insert or update of database_id on public.database_views
  for each row execute function private.database_child_before_write();

-- -----------------------------------------------------------------------------
-- 11. Comentarios
-- -----------------------------------------------------------------------------
create table public.comment_threads (
  id            uuid primary key default gen_random_uuid(),
  page_id       uuid not null references public.pages (id) on delete cascade,
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  resolved_at   timestamptz,
  resolved_by   uuid references auth.users (id) on delete set null,
  created_by    uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index comment_threads_page_idx on public.comment_threads (page_id);
create trigger comment_threads_workspace before insert or update of page_id on public.comment_threads
  for each row execute function private.set_workspace_from_page();

create table public.comments (
  id            uuid primary key default gen_random_uuid(),
  thread_id     uuid not null references public.comment_threads (id) on delete cascade,
  page_id       uuid not null references public.pages (id) on delete cascade,  -- desnormalizado para RLS
  author_id     uuid references auth.users (id) on delete set null,
  body          jsonb not null check (jsonb_typeof(body) = 'array'),  -- bloques BlockNote
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz
);
create index comments_thread_idx on public.comments (thread_id, created_at);
create trigger comments_updated_at before update on public.comments
  for each row execute function private.set_updated_at();

create table public.comment_reactions (
  comment_id  uuid not null references public.comments (id) on delete cascade,
  user_id     uuid not null references auth.users (id) on delete cascade,
  emoji       text not null check (char_length(emoji) <= 32),
  created_at  timestamptz not null default now(),
  primary key (comment_id, user_id, emoji)
);

-- -----------------------------------------------------------------------------
-- 12. Archivos (metadatos; los binarios viven en Supabase Storage)
-- -----------------------------------------------------------------------------
create table public.files (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  page_id       uuid references public.pages (id) on delete set null,
  object_path   text not null unique,  -- '{workspace_id}/{file_id}/{nombre}' en el bucket privado
  mime_type     text not null check (mime_type ~ '^[a-z]+/[a-z0-9.+-]+$'),
  size_bytes    bigint not null check (size_bytes >= 0),
  uploaded_by   uuid references auth.users (id) on delete set null,
  created_at    timestamptz not null default now()
);
create index files_workspace_idx on public.files (workspace_id);
create index files_page_idx on public.files (page_id);
create trigger files_workspace before insert or update of page_id on public.files
  for each row execute function private.set_workspace_from_page();

-- -----------------------------------------------------------------------------
-- 13. IA: fragmentos indexados, conversaciones y consumo
-- -----------------------------------------------------------------------------
create table public.page_chunks (
  id               bigint generated always as identity primary key,
  page_id          uuid not null references public.pages (id) on delete cascade,
  workspace_id     uuid not null references public.workspaces (id) on delete cascade,
  chunk_index      integer not null,
  content          text not null,
  content_hash     text not null,
  token_count      integer,
  embedding        extensions.vector(1024) not null,  -- voyage-4 (1024 dims por defecto)
  embedding_model  text not null,
  created_at       timestamptz not null default now(),
  unique (page_id, chunk_index)
);
create index page_chunks_workspace_idx on public.page_chunks (workspace_id);
-- Ojo: con HNSW el filtro por workspace se aplica DESPUÉS del índice; en la Fase 5
-- se valida pgvector >= 0.8 con `hnsw.iterative_scan` o búsqueda exacta por workspace.
create index page_chunks_embedding_hnsw on public.page_chunks
  using hnsw (embedding extensions.vector_cosine_ops);

-- Cola de (re)indexado: la rellena un trigger y la consume un job del servidor.
create table private.index_queue (
  page_id      uuid primary key references public.pages (id) on delete cascade,
  workspace_id uuid not null,
  enqueued_at  timestamptz not null default now(),
  attempts     integer not null default 0
);

create function private.enqueue_index() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.content_hash is distinct from old.content_hash then
    insert into private.index_queue (page_id, workspace_id)
    values (new.page_id, new.workspace_id)
    on conflict (page_id) do update set enqueued_at = now(), attempts = 0;
  end if;
  return null;
end $$;
create trigger page_contents_enqueue_index after insert or update of plain_text on public.page_contents
  for each row execute function private.enqueue_index();

create table public.ai_conversations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  title         text not null default '' check (char_length(title) <= 200),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index ai_conversations_user_idx on public.ai_conversations (user_id, workspace_id, updated_at desc);

create table public.ai_messages (
  id               uuid primary key default gen_random_uuid(),
  conversation_id  uuid not null references public.ai_conversations (id) on delete cascade,
  role             text not null check (role in ('user', 'assistant')),
  content          text not null,
  citations        jsonb not null default '[]'::jsonb,  -- [{page_id, chunk_index}]
  model            text,
  input_tokens     integer,
  output_tokens    integer,
  created_at       timestamptz not null default now()
);
create index ai_messages_conversation_idx on public.ai_messages (conversation_id, created_at);

-- Libro mayor de consumo (inmutable) + contador mensual para comprobar límites.
create table public.usage_events (
  id                  bigint generated always as identity primary key,
  workspace_id        uuid not null references public.workspaces (id) on delete cascade,
  user_id             uuid references auth.users (id) on delete set null,
  feature             public.ai_feature not null,
  model               text not null,
  input_tokens        integer not null default 0,
  output_tokens       integer not null default 0,
  cache_read_tokens   integer not null default 0,
  credits             integer not null,
  created_at          timestamptz not null default now()
);
create index usage_events_workspace_idx on public.usage_events (workspace_id, created_at desc);

create table public.usage_counters (
  workspace_id  uuid not null references public.workspaces (id) on delete cascade,
  period_start  date not null,  -- primer día del mes (UTC)
  metric        text not null check (metric in ('ai_credits')),
  value         integer not null default 0 check (value >= 0),
  primary key (workspace_id, period_start, metric)
);

-- Reserva créditos de forma atómica ANTES de llamar a la API de Anthropic.
-- Devuelve los créditos restantes o lanza 'plan_limit_ai' si no hay saldo.
-- Solo la invoca el servidor (secret key), nunca el navegador.
create function private.reserve_ai_credits(p_workspace_id uuid, p_credits integer)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_limit   integer;
  v_period  date := date_trunc('month', now() at time zone 'utc')::date;
  v_used    integer;
begin
  if p_credits <= 0 then
    raise exception 'credits must be positive' using errcode = '22023';
  end if;
  select pl.ai_credits_per_month into v_limit
    from public.workspaces w join public.plan_limits pl on pl.plan = w.plan
   where w.id = p_workspace_id;
  if v_limit is null then
    raise exception 'workspace not found' using errcode = '23503';
  end if;

  insert into public.usage_counters (workspace_id, period_start, metric, value)
  values (p_workspace_id, v_period, 'ai_credits', 0)
  on conflict do nothing;

  select value into v_used from public.usage_counters
   where workspace_id = p_workspace_id and period_start = v_period and metric = 'ai_credits'
   for update;

  if v_used + p_credits > v_limit then
    raise exception 'plan_limit_ai' using errcode = 'P0001';
  end if;

  update public.usage_counters set value = value + p_credits
   where workspace_id = p_workspace_id and period_start = v_period and metric = 'ai_credits';
  return v_limit - v_used - p_credits;
end $$;
revoke all on function private.reserve_ai_credits(uuid, integer) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 14. Facturación (solo escribe el webhook de Stripe con la secret key)
-- -----------------------------------------------------------------------------
create table public.billing_customers (
  workspace_id        uuid primary key references public.workspaces (id) on delete cascade,
  stripe_customer_id  text not null unique,
  created_at          timestamptz not null default now()
);

create table public.subscriptions (
  id                    text primary key,  -- sub_…
  workspace_id          uuid not null references public.workspaces (id) on delete cascade,
  stripe_customer_id    text not null,
  status                public.subscription_status not null,
  price_id              text not null,
  quantity              integer not null default 1 check (quantity > 0),
  cancel_at_period_end  boolean not null default false,
  current_period_end    timestamptz,
  trial_end             timestamptz,
  canceled_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create index subscriptions_workspace_idx on public.subscriptions (workspace_id);
create trigger subscriptions_updated_at before update on public.subscriptions
  for each row execute function private.set_updated_at();

-- Idempotencia de webhooks: cada evento de Stripe se procesa una sola vez.
create table private.stripe_events (
  id            text primary key,  -- evt_…
  type          text not null,
  received_at   timestamptz not null default now(),
  processed_at  timestamptz,
  error         text
);

-- -----------------------------------------------------------------------------
-- 15. Auditoría y RGPD
-- -----------------------------------------------------------------------------
create table public.audit_log (
  id            bigint generated always as identity primary key,
  workspace_id  uuid references public.workspaces (id) on delete cascade,
  actor_id      uuid references auth.users (id) on delete set null,
  action        text not null,  -- 'member.removed', 'share_link.created', 'data.exported'…
  target_type   text,
  target_id     text,
  metadata      jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now()
);
create index audit_log_workspace_idx on public.audit_log (workspace_id, created_at desc);

create table public.data_requests (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null references auth.users (id) on delete cascade,
  type           public.data_request_type not null,
  status         public.data_request_status not null default 'pending',
  workspace_id   uuid references public.workspaces (id) on delete set null,
  file_path      text,         -- ZIP de exportación (bucket privado, URL firmada y caducable)
  scheduled_for  timestamptz,  -- borrado: fin del periodo de gracia
  completed_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index data_requests_user_idx on public.data_requests (user_id, created_at desc);

-- -----------------------------------------------------------------------------
-- 16. Límite de páginas por plan (se aplica en BD, no solo en la UI)
-- -----------------------------------------------------------------------------
create function private.enforce_page_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
  v_count integer;
begin
  select pl.max_pages into v_limit
    from public.workspaces w join public.plan_limits pl on pl.plan = w.plan
   where w.id = new.workspace_id;
  if v_limit is null then
    return new;  -- ilimitado
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.workspace_id::text, 0));
  select count(*) into v_count from public.pages where workspace_id = new.workspace_id;
  if v_count >= v_limit then
    raise exception 'plan_limit_pages' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger pages_enforce_limit before insert on public.pages
  for each row execute function private.enforce_page_limit();

-- -----------------------------------------------------------------------------
-- 17. RPC públicas (security definer, validan todo explícitamente)
-- -----------------------------------------------------------------------------
-- Slug a partir de un texto: minúsculas, sin acentos, [a-z0-9-].
create function private.slugify(p_text text) returns text
language sql immutable set search_path = '' as $$
  select btrim(left(btrim(regexp_replace(lower(private.immutable_unaccent(coalesce(p_text, ''))),
                                         '[^a-z0-9]+', '-', 'g'), '-'), 30), '-')
$$;

create function public.create_workspace(p_name text, p_slug text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_name text := btrim(coalesce(p_name, ''));
  v_slug text := lower(btrim(coalesce(p_slug, '')));
  v_base text;
  v_id   uuid;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if char_length(v_name) not between 1 and 100 then
    raise exception 'invalid_workspace_name' using errcode = '22023';
  end if;
  if v_slug = '' then
    v_base := private.slugify(v_name);
    if char_length(v_base) < 2 then
      v_base := 'espacio';
    end if;
    loop
      v_slug := v_base || '-' || substr(md5(random()::text || clock_timestamp()::text), 1, 6);
      exit when not exists (select 1 from public.workspaces w where w.slug = v_slug);
    end loop;
  end if;
  insert into public.workspaces (name, slug, created_by)
  values (v_name, v_slug, v_uid)
  returning id into v_id;
  insert into public.workspace_members (workspace_id, user_id, role) values (v_id, v_uid, 'owner');
  insert into public.audit_log (workspace_id, actor_id, action, target_type, target_id)
  values (v_id, v_uid, 'workspace.created', 'workspace', v_id::text);
  return v_id;
end $$;

create function public.accept_invitation(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid   uuid := auth.uid();
  v_email text := auth.jwt() ->> 'email';
  v_inv   public.workspace_invitations;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_inv from public.workspace_invitations
   where token_hash = extensions.digest(p_token, 'sha256')
     and accepted_at is null and expires_at > now()
   for update;
  if not found or lower(v_inv.email::text) <> lower(coalesce(v_email, '')) then
    raise exception 'invalid or expired invitation' using errcode = '42501';
  end if;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_inv.workspace_id, v_uid, v_inv.role)
  on conflict (workspace_id, user_id) do nothing;
  update public.workspace_invitations set accepted_at = now() where id = v_inv.id;
  return v_inv.workspace_id;
end $$;

-- Usuario con sesión que abre un enlace 'comment'/'edit' (o 'view' sin anónimo).
create function public.redeem_share_link(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_link public.share_links;
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select * into v_link from public.share_links
   where token = p_token and (expires_at is null or expires_at > now());
  if not found then
    raise exception 'invalid or expired link' using errcode = '42501';
  end if;
  insert into public.page_members (page_id, user_id, access, share_link_id, granted_by)
  values (v_link.page_id, v_uid, v_link.access, v_link.id, v_link.created_by)
  on conflict (page_id, user_id) do update
    set access = greatest(public.page_members.access, excluded.access);
  return v_link.page_id;
end $$;

-- Lectura pública (anónima) de una página publicada en la web, o de una subpágina suya.
create function public.get_shared_page(p_token text, p_page_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'icon', p.icon, 'cover_url', p.cover_url,
           'kind', p.kind, 'blocks', c.blocks, 'updated_at', p.updated_at)
    from public.share_links l
    join public.pages p on p.id = coalesce(p_page_id, l.page_id)
    join public.page_contents c on c.page_id = p.id
   where l.token = p_token
     and l.allow_anonymous
     and (l.expires_at is null or l.expires_at > now())
     and p.path @> array[l.page_id]
     and p.archived_at is null
$$;

-- Búsqueda semántica para el chat RAG: solo devuelve fragmentos de páginas que el
-- usuario actual puede ver (los permisos se aplican aquí, no en el cliente).
create function public.match_page_chunks(
  p_workspace_id uuid,
  p_query_embedding extensions.vector(1024),
  p_match_count integer default 12
) returns table (page_id uuid, chunk_index integer, content text, similarity double precision)
language sql stable security definer set search_path = '' as $$
  select c.page_id, c.chunk_index, c.content,
         1 - (c.embedding operator(extensions.<=>) p_query_embedding) as similarity
    from public.page_chunks c
    join public.pages p on p.id = c.page_id
   where c.workspace_id = p_workspace_id
     and p.archived_at is null
     and private.page_access(p.workspace_id, p.path, p.private_owner_id) is not null
   order by c.embedding operator(extensions.<=>) p_query_embedding
   limit least(greatest(p_match_count, 1), 50)
$$;

revoke all on function public.create_workspace(text, text)  from public, anon;
revoke all on function public.accept_invitation(text)       from public, anon;
revoke all on function public.redeem_share_link(text)       from public, anon;
revoke all on function public.match_page_chunks(uuid, extensions.vector, integer) from public, anon;
grant execute on function public.create_workspace(text, text)  to authenticated;
grant execute on function public.accept_invitation(text)       to authenticated;
grant execute on function public.redeem_share_link(text)       to authenticated;
grant execute on function public.match_page_chunks(uuid, extensions.vector, integer) to authenticated;
grant execute on function public.get_shared_page(text, uuid)   to anon, authenticated;
-- Pendientes para la Fase 1 (mismo patrón): set_member_role, remove_member,
-- leave_workspace, transfer_ownership, create_database, restore_page.

-- -----------------------------------------------------------------------------
-- 18. Privilegios por tabla/columna (además de RLS)
-- -----------------------------------------------------------------------------
-- Supabase concede por defecto todo a anon/authenticated en `public`: lo recortamos.
revoke all on all tables in schema public from anon;
grant select on public.plan_limits to anon, authenticated;

-- Tablas de solo lectura para el cliente (escriben RPC, triggers o el servidor):
revoke insert, update, delete on
  public.workspace_members, public.billing_customers, public.subscriptions,
  public.usage_events, public.usage_counters, public.audit_log, public.page_chunks,
  public.plan_limits, public.profiles, public.workspaces
from authenticated;
-- Invitaciones: se crean solo con la RPC create_invitation (aplica el límite de miembros).
revoke insert, update on public.workspace_invitations from authenticated;
grant update (display_name, avatar_url, locale) on public.profiles to authenticated;
grant update (name, slug, icon) on public.workspaces to authenticated;

-- pages: el cliente nunca escribe path, database_id, created_by, timestamps…
revoke insert, update on public.pages from authenticated;
grant insert (id, workspace_id, parent_id, private_owner_id, kind, title, icon, cover_url,
              properties, position, is_inline)
  on public.pages to authenticated;
grant update (parent_id, private_owner_id, title, icon, cover_url, properties, position,
              is_inline, archived_at, archived_by)
  on public.pages to authenticated;

-- page_contents: la fila la crea el trigger; en la Fase 4 se retira también el UPDATE
-- (solo escribirá el servidor de colaboración).
revoke insert, update on public.page_contents from authenticated;
grant update (blocks, plain_text) on public.page_contents to authenticated;

-- Helpers de RLS: ejecutables por los roles de la API; los de uso exclusivo del
-- servidor se vuelven a restringir.
grant execute on all functions in schema private to authenticated, service_role;
revoke execute on function private.page_access_for_user(uuid, uuid) from authenticated;
revoke execute on function private.reserve_ai_credits(uuid, integer) from authenticated;

-- Que los objetos futuros no hereden los privilegios amplios por defecto.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from public, anon;

-- -----------------------------------------------------------------------------
-- 19. Row Level Security
-- -----------------------------------------------------------------------------
alter table public.plan_limits           enable row level security;
alter table public.profiles              enable row level security;
alter table public.legal_acceptances     enable row level security;
alter table public.workspaces            enable row level security;
alter table public.workspace_members     enable row level security;
alter table public.workspace_invitations enable row level security;
alter table public.pages                 enable row level security;
alter table public.share_links           enable row level security;
alter table public.page_members          enable row level security;
alter table public.page_contents         enable row level security;
alter table public.database_properties   enable row level security;
alter table public.page_relations        enable row level security;
alter table public.database_views        enable row level security;
alter table public.comment_threads       enable row level security;
alter table public.comments              enable row level security;
alter table public.comment_reactions     enable row level security;
alter table public.files                 enable row level security;
alter table public.page_chunks           enable row level security;  -- sin políticas: solo vía RPC
alter table public.ai_conversations      enable row level security;
alter table public.ai_messages           enable row level security;
alter table public.usage_events          enable row level security;
alter table public.usage_counters        enable row level security;
alter table public.billing_customers     enable row level security;
alter table public.subscriptions         enable row level security;
alter table public.audit_log             enable row level security;
alter table public.data_requests         enable row level security;

-- plan_limits: información pública de precios
create policy plan_limits_read on public.plan_limits for select to anon, authenticated using (true);

-- profiles: el propio usuario y quienes comparten workspace con él
create policy profiles_read on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or exists (
    select 1 from public.workspace_members m
     where m.user_id = profiles.id
       and m.workspace_id in (select private.my_workspace_ids()))
);
create policy profiles_update_self on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- legal_acceptances
create policy legal_read_own on public.legal_acceptances for select to authenticated
  using (user_id = (select auth.uid()));
create policy legal_insert_own on public.legal_acceptances for insert to authenticated
  with check (user_id = (select auth.uid()));

-- workspaces
create policy workspaces_read on public.workspaces for select to authenticated
  using (id in (select private.my_workspace_ids()));
create policy workspaces_update_admin on public.workspaces for update to authenticated
  using (private.workspace_role_of(id) in ('owner', 'admin'))
  with check (private.workspace_role_of(id) in ('owner', 'admin'));

-- workspace_members (mutaciones solo por RPC)
create policy members_read on public.workspace_members for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));

-- workspace_invitations
create policy invitations_admin_read on public.workspace_invitations for select to authenticated
  using (private.workspace_role_of(workspace_id) in ('owner', 'admin'));
create policy invitations_admin_delete on public.workspace_invitations for delete to authenticated
  using (private.workspace_role_of(workspace_id) in ('owner', 'admin'));

-- pages
-- Lectura: tres caminos (permisivos, se combinan con OR):
create policy pages_read_member on public.pages for select to authenticated
  using (private_owner_id is null and workspace_id in (select private.my_workspace_ids()));
create policy pages_read_private on public.pages for select to authenticated
  using (private_owner_id = (select auth.uid())
         and workspace_id in (select private.my_workspace_ids()));
create policy pages_read_shared on public.pages for select to authenticated
  using (path && (select private.my_granted_page_ids()));
-- Escritura: el WITH CHECK se evalúa tras los triggers BEFORE (con el path ya recalculado),
-- así que mover una página a un sitio sin permiso falla.
create policy pages_insert on public.pages for insert to authenticated with check (
  case when parent_id is null
       then workspace_id in (select private.my_workspace_ids())
            and (private_owner_id is null or private_owner_id = (select auth.uid()))
       else private.page_access_by_id(parent_id) >= 'edit'
  end
);
create policy pages_update on public.pages for update to authenticated
  using (private.page_access(workspace_id, path, private_owner_id) >= 'edit')
  with check (private.page_access(workspace_id, path, private_owner_id) >= 'edit');
create policy pages_delete on public.pages for delete to authenticated
  using (archived_at is not null
         and private.page_access(workspace_id, path, private_owner_id) = 'full_access');

-- share_links y page_members: los gestiona quien tiene full_access sobre la página
create policy share_links_manage on public.share_links for all to authenticated
  using (private.page_access_by_id(page_id) = 'full_access')
  with check (private.page_access_by_id(page_id) = 'full_access'
              and created_by = (select auth.uid()));
create policy page_members_read on public.page_members for select to authenticated
  using (user_id = (select auth.uid()) or private.page_access_by_id(page_id) = 'full_access');
create policy page_members_manage on public.page_members for all to authenticated
  using (private.page_access_by_id(page_id) = 'full_access')
  with check (private.page_access_by_id(page_id) = 'full_access');

-- page_contents
create policy page_contents_read on public.page_contents for select to authenticated
  using (private.page_access_by_id(page_id) is not null);
create policy page_contents_update on public.page_contents for update to authenticated
  using (private.page_access_by_id(page_id) >= 'edit')
  with check (private.page_access_by_id(page_id) >= 'edit');

-- database_properties / database_views
create policy db_props_read on public.database_properties for select to authenticated
  using (private.page_access_by_id(database_id) is not null);
create policy db_props_write on public.database_properties for all to authenticated
  using (private.page_access_by_id(database_id) >= 'edit')
  with check (private.page_access_by_id(database_id) >= 'edit');
create policy db_views_read on public.database_views for select to authenticated
  using (private.page_access_by_id(database_id) is not null);
create policy db_views_write on public.database_views for all to authenticated
  using (private.page_access_by_id(database_id) >= 'edit')
  with check (private.page_access_by_id(database_id) >= 'edit');

-- page_relations
create policy relations_read on public.page_relations for select to authenticated
  using (private.page_access_by_id(from_page_id) is not null);
create policy relations_insert on public.page_relations for insert to authenticated
  with check (private.page_access_by_id(from_page_id) >= 'edit'
              and private.page_access_by_id(to_page_id) is not null);
create policy relations_delete on public.page_relations for delete to authenticated
  using (private.page_access_by_id(from_page_id) >= 'edit');

-- comentarios
create policy threads_read on public.comment_threads for select to authenticated
  using (private.page_access_by_id(page_id) is not null);
create policy threads_insert on public.comment_threads for insert to authenticated
  with check (private.page_access_by_id(page_id) >= 'comment'
              and created_by = (select auth.uid()));
create policy threads_update on public.comment_threads for update to authenticated
  using (private.page_access_by_id(page_id) >= 'comment')
  with check (private.page_access_by_id(page_id) >= 'comment');
create policy comments_read on public.comments for select to authenticated
  using (private.page_access_by_id(page_id) is not null);
create policy comments_insert on public.comments for insert to authenticated
  with check (private.page_access_by_id(page_id) >= 'comment'
              and author_id = (select auth.uid())
              and exists (select 1 from public.comment_threads t
                           where t.id = thread_id and t.page_id = comments.page_id));
create policy comments_update_own on public.comments for update to authenticated
  using (author_id = (select auth.uid()))
  with check (author_id = (select auth.uid()));
create policy comments_delete on public.comments for delete to authenticated
  using (author_id = (select auth.uid()) or private.page_access_by_id(page_id) = 'full_access');
create policy reactions_read on public.comment_reactions for select to authenticated
  using (exists (select 1 from public.comments c where c.id = comment_id));
create policy reactions_insert on public.comment_reactions for insert to authenticated
  with check (user_id = (select auth.uid())
              and exists (select 1 from public.comments c
                           where c.id = comment_id
                             and private.page_access_by_id(c.page_id) >= 'comment'));
create policy reactions_delete_own on public.comment_reactions for delete to authenticated
  using (user_id = (select auth.uid()));

-- files
create policy files_read on public.files for select to authenticated using (
  workspace_id in (select private.my_workspace_ids())
  or (page_id is not null and private.page_access_by_id(page_id) is not null)
);
create policy files_insert on public.files for insert to authenticated with check (
  uploaded_by = (select auth.uid())
  and (workspace_id in (select private.my_workspace_ids())
       or (page_id is not null and private.page_access_by_id(page_id) >= 'edit'))
);
create policy files_delete on public.files for delete to authenticated using (
  uploaded_by = (select auth.uid())
  or private.workspace_role_of(workspace_id) in ('owner', 'admin')
);

-- IA: conversaciones privadas de cada usuario
create policy ai_conv_own on public.ai_conversations for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid())
              and workspace_id in (select private.my_workspace_ids()));
create policy ai_msgs_own on public.ai_messages for select to authenticated
  using (exists (select 1 from public.ai_conversations c
                  where c.id = conversation_id and c.user_id = (select auth.uid())));

-- consumo y facturación: visibles para owner/admin del workspace
create policy usage_events_read on public.usage_events for select to authenticated
  using (user_id = (select auth.uid())
         or private.workspace_role_of(workspace_id) in ('owner', 'admin'));
create policy usage_counters_read on public.usage_counters for select to authenticated
  using (workspace_id in (select private.my_workspace_ids()));
create policy billing_customers_read on public.billing_customers for select to authenticated
  using (private.workspace_role_of(workspace_id) in ('owner', 'admin'));
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (private.workspace_role_of(workspace_id) in ('owner', 'admin'));

-- auditoría y RGPD
create policy audit_read_admin on public.audit_log for select to authenticated
  using (private.workspace_role_of(workspace_id) in ('owner', 'admin'));
create policy data_requests_read_own on public.data_requests for select to authenticated
  using (user_id = (select auth.uid()));
create policy data_requests_insert_own on public.data_requests for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

-- -----------------------------------------------------------------------------
-- 20. Realtime (Broadcast privado). Se envían SOLO ids — nunca títulos ni
--     contenido — y el cliente vuelve a pedir los datos por la API (con RLS).
--     Temas: 'ws:<workspace_id>'  cambios del árbol (páginas de workspace)
--            'user:<user_id>'     cambios de páginas privadas de ese usuario
--            'db:<database_id>'   filas de una base de datos
--            'page:<page_id>'     comentarios de una página
-- -----------------------------------------------------------------------------
create function private.can_read_topic(p_topic text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare
  v_kind text := split_part(p_topic, ':', 1);
  v_id   text := split_part(p_topic, ':', 2);
begin
  if v_id !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    return false;
  end if;
  return case v_kind
    when 'ws'   then exists (select 1 from public.workspace_members m
                              where m.workspace_id = v_id::uuid and m.user_id = auth.uid())
    when 'user' then v_id::uuid = auth.uid()
    when 'db'   then private.page_access_by_id(v_id::uuid) is not null
    when 'page' then private.page_access_by_id(v_id::uuid) is not null
    else false
  end;
end $$;

create policy realtime_read on realtime.messages for select to authenticated
  using (realtime.messages.extension = 'broadcast'
         and private.can_read_topic((select realtime.topic())));
-- Sin política de INSERT: los clientes no emiten; solo la base de datos (realtime.send).

create function private.broadcast_page_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.pages := coalesce(new, old);
begin
  if pg_trigger_depth() > 1 then
    return null;  -- en movimientos/papelera basta con el evento de la raíz del subárbol
  end if;
  perform realtime.send(
    jsonb_build_object('id', v_row.id, 'parent_id', v_row.parent_id, 'op', tg_op),
    'page_changed',
    case when v_row.private_owner_id is null then 'ws:' || v_row.workspace_id
         else 'user:' || v_row.private_owner_id end,
    true);
  if v_row.database_id is not null then
    perform realtime.send(jsonb_build_object('id', v_row.id, 'op', tg_op),
                          'row_changed', 'db:' || v_row.database_id, true);
  end if;
  return null;
end $$;
create trigger pages_broadcast after insert or update or delete on public.pages
  for each row execute function private.broadcast_page_change();

create function private.broadcast_database_schema_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('table', tg_table_name, 'op', tg_op),
                        'schema_changed', 'db:' || coalesce(new.database_id, old.database_id), true);
  return null;
end $$;
create trigger database_properties_broadcast after insert or update or delete on public.database_properties
  for each row execute function private.broadcast_database_schema_change();
create trigger database_views_broadcast after insert or update or delete on public.database_views
  for each row execute function private.broadcast_database_schema_change();

create function private.broadcast_comment_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform realtime.send(jsonb_build_object('table', tg_table_name, 'op', tg_op),
                        'comments_changed', 'page:' || coalesce(new.page_id, old.page_id), true);
  return null;
end $$;
create trigger comment_threads_broadcast after insert or update or delete on public.comment_threads
  for each row execute function private.broadcast_comment_change();
create trigger comments_broadcast after insert or update or delete on public.comments
  for each row execute function private.broadcast_comment_change();

-- -----------------------------------------------------------------------------
-- 21. Storage (bucket privado 'workspace-files'; ruta '{workspace_id}/{file_id}/{nombre}')
--     Los invitados y las páginas públicas reciben URLs firmadas generadas por el
--     servidor tras comprobar permisos; por eso aquí solo entran miembros.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('workspace-files', 'workspace-files', false, 100 * 1024 * 1024)
on conflict (id) do nothing;

create policy storage_member_read on storage.objects for select to authenticated using (
  bucket_id = 'workspace-files'
  and (storage.foldername(name))[1] in (select w::text from private.my_workspace_ids() w)
);
create policy storage_member_insert on storage.objects for insert to authenticated with check (
  bucket_id = 'workspace-files'
  and (storage.foldername(name))[1] in (select w::text from private.my_workspace_ids() w)
);
create policy storage_owner_delete on storage.objects for delete to authenticated using (
  bucket_id = 'workspace-files' and owner_id = (select auth.uid())::text
);
