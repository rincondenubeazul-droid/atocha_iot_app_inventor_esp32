-- =============================================================================
-- Fase 4: colaboración en tiempo real, compartir y comentarios.
--
-- * El contenido pasa a tener como fuente de verdad el estado Yjs (`ydoc`), que
--   solo escribe el servidor de colaboración (clave secreta) con las RPC collab_*.
--   `blocks` y `plain_text` son derivados; el cliente ya no los escribe.
-- * Compartir: invitados por email (RPC), enlaces con permiso y publicación en la
--   web. Los invitados nunca tienen `full_access` y cuentan para `max_guests`.
-- * Comentarios: privilegios por columna, autor y fechas puestos por triggers,
--   validación del cuerpo y lectura con nombres de autor por RPC.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Contenido: solo el servidor de colaboración
-- -----------------------------------------------------------------------------
revoke execute on function public.save_page_content(uuid, bigint, jsonb, text) from authenticated;

-- Nivel de acceso de un usuario a una página (null = ninguno o archivada).
create function public.collab_page_access(p_user_id uuid, p_page_id uuid)
returns public.page_access
language sql stable security definer set search_path = '' as $$
  select private.page_access_for_user(p_user_id, p_page_id)
$$;

-- Estado guardado de una página: Yjs en base64 (null si nunca se editó en
-- colaboración) y el snapshot de bloques para migrar las páginas de la Fase 2.
create function public.collab_load_document(p_page_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'ydoc', case when c.ydoc is null then null else encode(c.ydoc, 'base64') end,
           'blocks', c.blocks)
    from public.page_contents c
   where c.page_id = p_page_id
$$;

-- Guarda el estado Yjs y sus derivados (bloques y texto plano) de una vez.
create function public.collab_store_document(
  p_page_id    uuid,
  p_ydoc       text,
  p_blocks     jsonb,
  p_plain_text text,
  p_user_id    uuid
) returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_state   bytea;
  v_version bigint;
begin
  if p_ydoc is null or p_blocks is null or jsonb_typeof(p_blocks) <> 'array'
     or p_plain_text is null then
    raise exception 'invalid_content' using errcode = 'P0001';
  end if;
  v_state := decode(p_ydoc, 'base64');
  if octet_length(v_state) > 16 * 1024 * 1024
     or octet_length(p_blocks::text) > 2 * 1024 * 1024
     or char_length(p_plain_text) > 500000 then
    raise exception 'content_too_large' using errcode = 'P0001';
  end if;
  if not private.content_urls_are_safe(p_blocks) then
    raise exception 'invalid_content' using errcode = 'P0001';
  end if;

  update public.page_contents
     set ydoc = v_state, blocks = p_blocks, plain_text = p_plain_text, updated_by = p_user_id
   where page_id = p_page_id
  returning version into v_version;
  if not found then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  return v_version;
end $$;

revoke all on function public.collab_page_access(uuid, uuid) from public, anon, authenticated;
revoke all on function public.collab_load_document(uuid) from public, anon, authenticated;
revoke all on function public.collab_store_document(uuid, text, jsonb, text, uuid)
  from public, anon, authenticated;
grant execute on function public.collab_page_access(uuid, uuid) to service_role;
grant execute on function public.collab_load_document(uuid) to service_role;
grant execute on function public.collab_store_document(uuid, text, jsonb, text, uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 2. Invitados y enlaces
-- -----------------------------------------------------------------------------
-- El acceso total es solo para miembros del workspace.
alter table public.page_members
  add constraint page_members_guest_access check (access <> 'full_access');

-- Una sola publicación en la web por página.
create unique index share_links_public_page_idx on public.share_links (page_id)
  where allow_anonymous;

-- El token lo genera la base de datos (32 bytes aleatorios en base64url).
alter table public.share_links
  alter column token set default
    translate(encode(extensions.gen_random_bytes(32), 'base64'), '+/=', '-_');

create function private.share_links_before_insert() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.created_by := coalesce(auth.uid(), new.created_by);
  return new;
end $$;
create trigger share_links_before_insert before insert on public.share_links
  for each row execute function private.share_links_before_insert();

revoke insert, update on public.share_links from authenticated;
grant insert (page_id, access, allow_anonymous, expires_at) on public.share_links to authenticated;

-- Los invitados se añaden por RPC (aplican el límite del plan); el cliente solo
-- cambia su nivel de acceso o los quita.
revoke insert, update on public.page_members from authenticated;
grant update (access) on public.page_members to authenticated;

-- Personas con acceso explícito a páginas del workspace que no son miembros.
create function private.workspace_guest_count(p_workspace_id uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(distinct pm.user_id)::integer
    from public.page_members pm
    join public.pages p on p.id = pm.page_id
   where p.workspace_id = p_workspace_id
     and not exists (select 1 from public.workspace_members m
                      where m.workspace_id = p_workspace_id and m.user_id = pm.user_id)
$$;

-- Lanza plan_limit_guests si añadir a este usuario como invitado supera el plan.
create function private.assert_guest_allowed(p_workspace_id uuid, p_user_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare
  v_limit integer;
begin
  if exists (select 1 from public.workspace_members m
              where m.workspace_id = p_workspace_id and m.user_id = p_user_id)
     or exists (select 1 from public.page_members pm
                  join public.pages p on p.id = pm.page_id
                 where p.workspace_id = p_workspace_id and pm.user_id = p_user_id) then
    return;  -- miembro o ya invitado: no suma
  end if;
  select l.max_guests into v_limit
    from public.workspaces w join public.plan_limits l on l.plan = w.plan
   where w.id = p_workspace_id;
  if v_limit is not null and private.workspace_guest_count(p_workspace_id) >= v_limit then
    raise exception 'plan_limit_guests' using errcode = 'P0001';
  end if;
end $$;

-- Invita a una persona con cuenta a una página (y sus subpáginas).
create function public.share_page_with_email(
  p_page_id uuid,
  p_email   text,
  p_access  public.page_access
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid       uuid := auth.uid();
  v_workspace uuid;
  v_target    uuid;
  v_name      text;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select p.workspace_id into v_workspace
    from public.pages p where p.id = p_page_id and p.archived_at is null;
  if not found or coalesce(private.page_access_by_id(p_page_id) <> 'full_access', true) then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  if p_access is null or p_access = 'full_access' then
    raise exception 'invalid_access' using errcode = 'P0001';
  end if;
  select pr.id, pr.display_name into v_target, v_name
    from public.profiles pr
   where lower(pr.email::text) = lower(trim(p_email));
  if v_target is null then
    raise exception 'user_not_found' using errcode = 'P0001';
  end if;
  if v_target = v_uid then
    raise exception 'cannot_share_with_self' using errcode = 'P0001';
  end if;
  perform private.assert_guest_allowed(v_workspace, v_target);

  insert into public.page_members (page_id, user_id, access, granted_by)
  values (p_page_id, v_target, p_access, v_uid)
  on conflict (page_id, user_id) do update
    set access = excluded.access, share_link_id = null, granted_by = excluded.granted_by;
  return jsonb_build_object('user_id', v_target, 'name', v_name);
end $$;

-- Invitados y enlaces de una página (solo para quien tiene acceso total).
create function public.list_page_shares(p_page_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null
     or coalesce(private.page_access_by_id(p_page_id) <> 'full_access', true) then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'guests', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', pm.user_id, 'name', pr.display_name, 'email', pr.email,
               'access', pm.access, 'via_link', pm.share_link_id is not null)
             order by pm.created_at)
        from public.page_members pm
        join public.profiles pr on pr.id = pm.user_id
       where pm.page_id = p_page_id), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'token', l.token, 'access', l.access,
               'allow_anonymous', l.allow_anonymous, 'created_at', l.created_at)
             order by l.created_at)
        from public.share_links l
       where l.page_id = p_page_id
         and (l.expires_at is null or l.expires_at > now())), '[]'::jsonb));
end $$;

-- Canjear un enlace que exige sesión. Un enlace de publicación (anónimo) no crea
-- invitados: se ve como página pública.
create or replace function public.redeem_share_link(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid  uuid := auth.uid();
  v_link public.share_links;
  v_workspace uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = 'P0001';
  end if;
  select l.* into v_link
    from public.share_links l
    join public.pages p on p.id = l.page_id
   where l.token = p_token
     and (l.expires_at is null or l.expires_at > now())
     and p.archived_at is null;
  if not found then
    raise exception 'invalid_share_link' using errcode = 'P0001';
  end if;
  if v_link.allow_anonymous
     or private.page_access_by_id(v_link.page_id) >= v_link.access then
    return v_link.page_id;  -- nada que conceder
  end if;
  select p.workspace_id into v_workspace from public.pages p where p.id = v_link.page_id;
  perform private.assert_guest_allowed(v_workspace, v_uid);
  insert into public.page_members (page_id, user_id, access, share_link_id, granted_by)
  values (v_link.page_id, v_uid, v_link.access, v_link.id, v_link.created_by)
  on conflict (page_id, user_id) do update
    set access = greatest(public.page_members.access, excluded.access);
  return v_link.page_id;
end $$;

-- Página publicada (o una de sus subpáginas) para lectores sin sesión, con sus
-- subpáginas directas y la ruta desde la raíz publicada.
create or replace function public.get_shared_page(p_token text, p_page_id uuid default null)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'id', p.id, 'title', p.title, 'icon', p.icon, 'cover_url', p.cover_url,
           'kind', p.kind, 'blocks', c.blocks, 'updated_at', p.updated_at,
           'root_id', l.page_id,
           'ancestors', coalesce((
             select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'icon', a.icon)
                              order by array_position(p.path, a.id))
               from public.pages a
              where a.id = any (p.path[array_position(p.path, l.page_id):array_length(p.path, 1) - 1])
                and a.archived_at is null), '[]'::jsonb),
           'children', coalesce((
             select jsonb_agg(jsonb_build_object('id', ch.id, 'title', ch.title, 'icon', ch.icon,
                                                 'kind', ch.kind)
                              order by ch.position, ch.id)
               from public.pages ch
              where ch.parent_id = p.id and ch.archived_at is null), '[]'::jsonb))
    from public.share_links l
    join public.pages p on p.id = coalesce(p_page_id, l.page_id)
    join public.page_contents c on c.page_id = p.id
   where l.token = p_token
     and l.allow_anonymous
     and (l.expires_at is null or l.expires_at > now())
     and p.path @> array[l.page_id]
     and p.archived_at is null
$$;

-- Ruta en Storage de una imagen de una página publicada (para firmarla en el
-- servidor). Solo la usa el servidor con la clave secreta.
create function public.get_shared_file(p_token text, p_file_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select f.object_path
    from public.files f
    join public.pages p on p.id = f.page_id
    join public.share_links l on l.token = p_token
   where f.id = p_file_id
     and f.uploaded_at is not null
     and l.allow_anonymous
     and (l.expires_at is null or l.expires_at > now())
     and p.path @> array[l.page_id]
     and p.archived_at is null
$$;

revoke all on function public.share_page_with_email(uuid, text, public.page_access) from public, anon;
revoke all on function public.list_page_shares(uuid) from public, anon;
revoke all on function public.get_shared_file(text, uuid) from public, anon, authenticated;
grant execute on function public.share_page_with_email(uuid, text, public.page_access) to authenticated;
grant execute on function public.list_page_shares(uuid) to authenticated;
grant execute on function public.get_shared_file(text, uuid) to service_role;
revoke all on function private.workspace_guest_count(uuid) from public, anon, authenticated;
revoke all on function private.assert_guest_allowed(uuid, uuid) from public, anon, authenticated;
revoke all on function private.share_links_before_insert() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 3. Comentarios
-- -----------------------------------------------------------------------------
-- Cuerpo: lista de párrafos [{"text": "..."}], con texto y de tamaño acotado.
create function private.is_valid_comment_body(p_body jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  v_item  jsonb;
  v_total integer := 0;
begin
  if p_body is null or jsonb_typeof(p_body) <> 'array'
     or jsonb_array_length(p_body) not between 1 and 50 then
    return false;
  end if;
  for v_item in select value from jsonb_array_elements(p_body) loop
    if jsonb_typeof(v_item) <> 'object'
       or (select count(*) from jsonb_object_keys(v_item)) <> 1
       or jsonb_typeof(v_item -> 'text') <> 'string' then
      return false;
    end if;
    v_total := v_total + char_length(v_item ->> 'text');
  end loop;
  return v_total between 1 and 10000 and btrim(
    (select string_agg(value ->> 'text', '') from jsonb_array_elements(p_body))) <> '';
end $$;

create function private.comment_threads_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
    new.resolved_at := null;
    new.resolved_by := null;
  elsif new.resolved_at is distinct from old.resolved_at then
    new.resolved_at := case when new.resolved_at is null then null else now() end;
    new.resolved_by := case when new.resolved_at is null then null else auth.uid() end;
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger comment_threads_before_write before insert or update on public.comment_threads
  for each row execute function private.comment_threads_before_write();

create function private.comments_before_write() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.author_id := coalesce(auth.uid(), new.author_id);
    new.deleted_at := null;
    if not exists (select 1 from public.comment_threads t
                    where t.id = new.thread_id and t.page_id = new.page_id) then
      raise exception 'invalid_comment' using errcode = 'P0001';
    end if;
  end if;
  if not private.is_valid_comment_body(new.body) then
    raise exception 'invalid_comment' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger comments_before_write before insert or update on public.comments
  for each row execute function private.comments_before_write();

-- Un hilo sin comentarios desaparece.
create function private.comments_after_delete() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.comment_threads t
   where t.id = old.thread_id
     and not exists (select 1 from public.comments c where c.thread_id = old.thread_id);
  return null;
end $$;
create trigger comments_after_delete after delete on public.comments
  for each row execute function private.comments_after_delete();

create function private.comment_reactions_before_insert() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := coalesce(auth.uid(), new.user_id);
  if new.emoji <> all (array['👍', '❤️', '🎉', '😄', '👀', '✅']) then
    raise exception 'invalid_reaction' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger comment_reactions_before_insert before insert on public.comment_reactions
  for each row execute function private.comment_reactions_before_insert();

create function private.broadcast_reaction_change() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_page uuid;
begin
  select c.page_id into v_page from public.comments c
   where c.id = coalesce(new.comment_id, old.comment_id);
  if v_page is not null then
    perform realtime.send(jsonb_build_object('table', tg_table_name, 'op', tg_op),
                          'comments_changed', 'page:' || v_page, true);
  end if;
  return null;
end $$;
create trigger comment_reactions_broadcast after insert or delete on public.comment_reactions
  for each row execute function private.broadcast_reaction_change();

revoke insert, update on public.comment_threads from authenticated;
grant insert (id, page_id) on public.comment_threads to authenticated;
grant update (resolved_at) on public.comment_threads to authenticated;
revoke insert, update on public.comments from authenticated;
grant insert (id, thread_id, page_id, body) on public.comments to authenticated;
grant update (body) on public.comments to authenticated;
revoke insert, update on public.comment_reactions from authenticated;
grant insert (comment_id, emoji) on public.comment_reactions to authenticated;

-- Crea un hilo con su primer comentario (con los permisos de quien llama).
create function public.create_comment_thread(p_page_id uuid, p_body jsonb) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
begin
  if coalesce(private.page_access_by_id(p_page_id) < 'comment', true) then
    raise exception 'comment_not_allowed' using errcode = 'P0001';
  end if;
  insert into public.comment_threads (page_id) values (p_page_id) returning id into v_id;
  insert into public.comments (thread_id, page_id, body) values (v_id, p_page_id, p_body);
  return v_id;
end $$;

-- Hilos de una página con sus comentarios, autores (solo el nombre) y reacciones.
create function public.list_page_comments(p_page_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null or private.page_access_by_id(p_page_id) is null then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', t.id,
             'created_at', t.created_at,
             'resolved_at', t.resolved_at,
             'resolved_by', rb.display_name,
             'comments', (
               select coalesce(jsonb_agg(jsonb_build_object(
                        'id', c.id,
                        'author_id', c.author_id,
                        'author_name', a.display_name,
                        'mine', c.author_id = v_uid,
                        'body', c.body,
                        'created_at', c.created_at,
                        'edited', c.updated_at > c.created_at + interval '1 second',
                        'reactions', (
                          select coalesce(jsonb_agg(jsonb_build_object(
                                   'emoji', r.emoji, 'count', r.total, 'mine', r.mine)
                                   order by r.first_at), '[]'::jsonb)
                            from (select cr.emoji, count(*) as total, min(cr.created_at) as first_at,
                                         bool_or(cr.user_id = v_uid) as mine
                                    from public.comment_reactions cr
                                   where cr.comment_id = c.id
                                   group by cr.emoji) r))
                        order by c.created_at), '[]'::jsonb)
                 from public.comments c
                 left join public.profiles a on a.id = c.author_id
                where c.thread_id = t.id))
           order by t.created_at)
      from public.comment_threads t
      left join public.profiles rb on rb.id = t.resolved_by
     where t.page_id = p_page_id), '[]'::jsonb);
end $$;

revoke all on function public.create_comment_thread(uuid, jsonb) from public, anon;
revoke all on function public.list_page_comments(uuid) from public, anon;
grant execute on function public.create_comment_thread(uuid, jsonb) to authenticated;
grant execute on function public.list_page_comments(uuid) to authenticated;
revoke all on function private.comment_threads_before_write() from public, anon, authenticated;
revoke all on function private.comments_before_write() from public, anon, authenticated;
revoke all on function private.comments_after_delete() from public, anon, authenticated;
revoke all on function private.comment_reactions_before_insert() from public, anon, authenticated;
revoke all on function private.broadcast_reaction_change() from public, anon, authenticated;
revoke all on function private.is_valid_comment_body(jsonb) from public, anon;
