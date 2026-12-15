-- =============================================================================
-- Fase 2: editor de bloques.
--   1. El contenido se guarda solo con la RPC save_page_content (control de versión
--      optimista y validación de URLs); el cliente pierde el UPDATE directo.
--   2. Las subidas se registran con la RPC create_file_upload (permisos, tipo y
--      límite del plan) y el servidor las confirma tras comprobar el objeto real.
--   3. Storage deja de ser accesible con la sesión del usuario: el servidor genera
--      las URLs firmadas tras comprobar permisos con RLS sobre public.files.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Contenido de las páginas
-- -----------------------------------------------------------------------------

-- Solo se aceptan enlaces http(s), mailto o rutas relativas de la propia app, y
-- archivos servidos por /api/files/<uuid>. Evita `javascript:`, píxeles de
-- seguimiento externos y rutas protocol-relative (`//dominio`).
create function private.content_urls_are_safe(p_blocks jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select not exists (
           select 1 from jsonb_path_query(p_blocks, 'lax $.**.href') h
            where jsonb_typeof(h) <> 'string'
               or (h #>> '{}') !~* '^(https?://[^/\s]|mailto:[^\s]|/(?![/\\])|#)'
         )
     and not exists (
           select 1 from jsonb_path_query(p_blocks, 'lax $.**.url') u
            where jsonb_typeof(u) <> 'string'
               or ((u #>> '{}') <> ''
                   and (u #>> '{}') !~ '^/api/files/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
         )
$$;

create function public.save_page_content(
  p_page_id      uuid,
  p_base_version bigint,
  p_blocks       jsonb,
  p_plain_text   text
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_archived_at timestamptz;
  v_version     bigint;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select p.archived_at into v_archived_at from public.pages p where p.id = p_page_id;
  if not found or coalesce(private.page_access_by_id(p_page_id) < 'edit', true) then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  if v_archived_at is not null then
    raise exception 'page_archived' using errcode = 'P0001';
  end if;

  if p_blocks is null or jsonb_typeof(p_blocks) <> 'array'
     or p_base_version is null or p_plain_text is null then
    raise exception 'invalid_content' using errcode = 'P0001';
  end if;
  if octet_length(p_blocks::text) > 2 * 1024 * 1024 or char_length(p_plain_text) > 500000 then
    raise exception 'content_too_large' using errcode = 'P0001';
  end if;
  if not private.content_urls_are_safe(p_blocks) then
    raise exception 'invalid_content' using errcode = 'P0001';
  end if;

  update public.page_contents
     set blocks = p_blocks, plain_text = p_plain_text
   where page_id = p_page_id and version = p_base_version
  returning version into v_version;

  if not found then
    raise exception 'version_conflict' using errcode = 'P0001';
  end if;
  return v_version;
end $$;

revoke update on public.page_contents from authenticated;
revoke execute on function public.save_page_content(uuid, bigint, jsonb, text) from public, anon;
grant execute on function public.save_page_content(uuid, bigint, jsonb, text) to authenticated;

-- Portadas: solo archivos propios o fondos predefinidos (nunca URLs externas).
alter table public.pages add constraint pages_cover_url_format check (
  cover_url is null
  or cover_url ~ '^(/api/files/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|preset:[a-z0-9-]{1,32})$'
);

-- -----------------------------------------------------------------------------
-- 2. Archivos
-- -----------------------------------------------------------------------------

-- null mientras la subida está pendiente; el servidor lo rellena al confirmarla.
alter table public.files add column uploaded_at timestamptz;

-- Un miembro no debe ver los archivos de las páginas privadas de otro: si el
-- archivo pertenece a una página, manda el acceso a esa página.
drop policy files_read on public.files;
create policy files_read on public.files for select to authenticated using (
  case
    when page_id is null then workspace_id in (select private.my_workspace_ids())
    else private.page_access_by_id(page_id) is not null
  end
);

-- Las filas las crea la RPC y las confirma o borra el servidor.
drop policy files_insert on public.files;
drop policy files_delete on public.files;
revoke insert, update, delete on public.files from authenticated;

create function public.create_file_upload(
  p_page_id    uuid,
  p_file_name  text,
  p_mime_type  text,
  p_size_bytes bigint
) returns table (file_id uuid, object_path text)
language plpgsql security definer set search_path = '' as $$
declare
  v_workspace_id uuid;
  v_archived_at  timestamptz;
  v_limit        bigint;
  v_id           uuid := gen_random_uuid();
  v_name         text;
  v_path         text;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;

  select p.workspace_id, p.archived_at into v_workspace_id, v_archived_at
    from public.pages p where p.id = p_page_id;
  if not found or coalesce(private.page_access_by_id(p_page_id) < 'edit', true) then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  if v_archived_at is not null then
    raise exception 'page_archived' using errcode = 'P0001';
  end if;

  if p_mime_type is null or p_mime_type not in (select unnest(private.allowed_upload_mime_types())) then
    raise exception 'file_type_not_allowed' using errcode = 'P0001';
  end if;
  if p_size_bytes is null or p_size_bytes <= 0 then
    raise exception 'invalid_file' using errcode = 'P0001';
  end if;

  select pl.max_file_bytes into v_limit
    from public.workspaces w join public.plan_limits pl on pl.plan = w.plan
   where w.id = v_workspace_id;
  if p_size_bytes > v_limit then
    raise exception 'plan_limit_file_size' using errcode = 'P0001';
  end if;

  -- Nombre seguro para la ruta del objeto: [a-z0-9._-], sin puntos ni guiones en los extremos.
  v_name := lower(regexp_replace(coalesce(p_file_name, ''), '[^A-Za-z0-9._-]+', '-', 'g'));
  v_name := left(btrim(v_name, '-.'), 80);
  if v_name = '' then
    v_name := 'archivo';
  end if;
  v_path := v_workspace_id::text || '/' || v_id::text || '/' || v_name;

  insert into public.files (id, workspace_id, page_id, object_path, mime_type, size_bytes, uploaded_by)
  values (v_id, v_workspace_id, p_page_id, v_path, p_mime_type, p_size_bytes, auth.uid());

  return query select v_id, v_path;
end $$;

-- Tipos admitidos en las subidas (también se aplican en el bucket).
create function private.allowed_upload_mime_types() returns text[]
language sql immutable set search_path = '' as $$
  select array['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif']
$$;

revoke execute on function public.create_file_upload(uuid, text, text, bigint) from public, anon;
grant execute on function public.create_file_upload(uuid, text, text, bigint) to authenticated;
revoke execute on function private.content_urls_are_safe(jsonb) from public, anon;
revoke execute on function private.allowed_upload_mime_types() from public, anon;

-- -----------------------------------------------------------------------------
-- 3. Storage: sin acceso directo con la sesión del usuario
-- -----------------------------------------------------------------------------
drop policy storage_member_read on storage.objects;
drop policy storage_member_insert on storage.objects;
drop policy storage_owner_delete on storage.objects;

update storage.buckets
   set allowed_mime_types = private.allowed_upload_mime_types()
 where id = 'workspace-files';
