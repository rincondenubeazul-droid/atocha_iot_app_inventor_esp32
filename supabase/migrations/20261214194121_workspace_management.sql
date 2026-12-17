-- =============================================================================
-- Fase 1: gestión de workspaces (invitaciones, roles, salida, traspaso y borrado),
-- papelera (restaurar, listar, purga a 30 días) y búsqueda rápida por título.
--
-- Errores de negocio: SQLSTATE P0001 + mensaje-clave que la app traduce.
-- Errores de permisos: SQLSTATE 42501.
-- =============================================================================

-- Las funciones nuevas de `private` no son ejecutables por defecto: las que se
-- usen en políticas RLS deben concederse explícitamente.
alter default privileges in schema private revoke execute on functions from public;

-- -----------------------------------------------------------------------------
-- 1. Helpers
-- -----------------------------------------------------------------------------

-- Exige que el usuario actual tenga uno de los roles indicados; devuelve su rol.
create function private.assert_role(p_workspace_id uuid, p_roles public.workspace_role[])
returns public.workspace_role
language plpgsql stable security definer set search_path = '' as $$
declare
  v_role public.workspace_role;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select m.role into v_role
    from public.workspace_members m
   where m.workspace_id = p_workspace_id and m.user_id = auth.uid();
  if v_role is null or not (v_role = any (p_roles)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return v_role;
end $$;

-- Límite de miembros del plan. Al invitar cuentan también las invitaciones
-- pendientes (salvo la que se reemplaza); al aceptar, solo los miembros.
create function private.assert_member_capacity(
  p_workspace_id uuid,
  p_count_pending boolean,
  p_replacing_email extensions.citext default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
  v_used  integer;
begin
  select pl.max_members into v_limit
    from public.workspaces w join public.plan_limits pl on pl.plan = w.plan
   where w.id = p_workspace_id;
  if v_limit is null then
    return;  -- ilimitado
  end if;
  perform pg_advisory_xact_lock(hashtextextended('members:' || p_workspace_id::text, 0));
  select (select count(*) from public.workspace_members m where m.workspace_id = p_workspace_id)
       + case when p_count_pending then (
           select count(*) from public.workspace_invitations i
            where i.workspace_id = p_workspace_id
              and i.accepted_at is null
              and i.expires_at > now()
              and i.email is distinct from p_replacing_email)
         else 0 end
    into v_used;
  if v_used >= v_limit then
    raise exception 'plan_limit_members' using errcode = 'P0001';
  end if;
end $$;

create function private.audit(
  p_workspace_id uuid, p_action text, p_target_type text, p_target_id text,
  p_metadata jsonb default '{}'::jsonb
) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (workspace_id, actor_id, action, target_type, target_id, metadata)
  values (p_workspace_id, auth.uid(), p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb))
$$;

-- -----------------------------------------------------------------------------
-- 2. Invitaciones
-- -----------------------------------------------------------------------------

-- Crea (o renueva) una invitación y devuelve el token en claro UNA sola vez; en
-- la base de datos solo queda su sha256. El servidor lo envía por email.
create function public.create_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role public.workspace_role default 'member'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email extensions.citext := lower(btrim(coalesce(p_email, '')));
  v_token text;
  v_id    uuid;
begin
  perform private.assert_role(p_workspace_id, array['owner', 'admin']::public.workspace_role[]);
  if p_role is null or p_role = 'owner' then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if char_length(v_email::text) > 254 or v_email::text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.workspace_members m
               join public.profiles pr on pr.id = m.user_id
              where m.workspace_id = p_workspace_id and pr.email = v_email) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  perform private.assert_member_capacity(p_workspace_id, true, v_email);

  delete from public.workspace_invitations i
   where i.workspace_id = p_workspace_id and i.email = v_email and i.accepted_at is null;

  v_token := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
  insert into public.workspace_invitations (workspace_id, email, role, token_hash, invited_by)
  values (p_workspace_id, v_email, p_role, extensions.digest(v_token, 'sha256'), auth.uid())
  returning id into v_id;
  perform private.audit(p_workspace_id, 'member.invited', 'invitation', v_id::text,
                        jsonb_build_object('role', p_role));
  return v_token;
end $$;

-- Vista previa para la pantalla de aceptación (quien tiene el token ya está autorizado a verla).
create function public.get_invitation(p_token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'workspace_id', w.id,
           'workspace_name', w.name,
           'workspace_icon', w.icon,
           'inviter_name', pr.display_name,
           'email', i.email,
           'role', i.role,
           'status', case when i.accepted_at is not null then 'accepted'
                          when i.expires_at <= now() then 'expired'
                          else 'pending' end)
    from public.workspace_invitations i
    join public.workspaces w on w.id = i.workspace_id
    left join public.profiles pr on pr.id = i.invited_by
   where i.token_hash = extensions.digest(coalesce(p_token, ''), 'sha256')
$$;

create or replace function public.accept_invitation(p_token text) returns uuid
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
   where token_hash = extensions.digest(coalesce(p_token, ''), 'sha256')
   for update;
  if not found or v_inv.accepted_at is not null or v_inv.expires_at <= now() then
    raise exception 'invitation_invalid' using errcode = 'P0001';
  end if;
  if lower(v_inv.email::text) <> lower(coalesce(v_email, '')) then
    raise exception 'invitation_email_mismatch' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.workspace_members m
                  where m.workspace_id = v_inv.workspace_id and m.user_id = v_uid) then
    perform private.assert_member_capacity(v_inv.workspace_id, false);
    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_inv.workspace_id, v_uid, v_inv.role);
    perform private.audit(v_inv.workspace_id, 'member.joined', 'user', v_uid::text,
                          jsonb_build_object('role', v_inv.role));
  end if;
  update public.workspace_invitations set accepted_at = now() where id = v_inv.id;
  return v_inv.workspace_id;
end $$;

-- -----------------------------------------------------------------------------
-- 3. Miembros
-- -----------------------------------------------------------------------------
-- Reglas: el rol 'owner' solo cambia con transfer_ownership; nadie cambia su propio
-- rol ni se expulsa a sí mismo (para eso, leave_workspace); un admin solo gestiona
-- a miembros con rol 'member'.

create function public.set_member_role(
  p_workspace_id uuid,
  p_user_id uuid,
  p_role public.workspace_role
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor  public.workspace_role;
  v_target public.workspace_role;
begin
  v_actor := private.assert_role(p_workspace_id, array['owner', 'admin']::public.workspace_role[]);
  if p_role is null or p_role = 'owner' then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'cannot_change_own_role' using errcode = 'P0001';
  end if;
  select m.role into v_target from public.workspace_members m
   where m.workspace_id = p_workspace_id and m.user_id = p_user_id
   for update;
  if v_target is null then
    raise exception 'member_not_found' using errcode = 'P0001';
  end if;
  if v_target = 'owner' or (v_actor = 'admin' and v_target <> 'member') then
    raise exception 'insufficient_role' using errcode = 'P0001';
  end if;
  update public.workspace_members set role = p_role
   where workspace_id = p_workspace_id and user_id = p_user_id;
  perform private.audit(p_workspace_id, 'member.role_changed', 'user', p_user_id::text,
                        jsonb_build_object('from', v_target, 'to', p_role));
end $$;

create function public.remove_member(p_workspace_id uuid, p_user_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_actor  public.workspace_role;
  v_target public.workspace_role;
begin
  v_actor := private.assert_role(p_workspace_id, array['owner', 'admin']::public.workspace_role[]);
  if p_user_id = auth.uid() then
    raise exception 'use_leave_workspace' using errcode = 'P0001';
  end if;
  select m.role into v_target from public.workspace_members m
   where m.workspace_id = p_workspace_id and m.user_id = p_user_id
   for update;
  if v_target is null then
    raise exception 'member_not_found' using errcode = 'P0001';
  end if;
  if v_target = 'owner' or (v_actor = 'admin' and v_target <> 'member') then
    raise exception 'insufficient_role' using errcode = 'P0001';
  end if;
  delete from public.workspace_members where workspace_id = p_workspace_id and user_id = p_user_id;
  perform private.audit(p_workspace_id, 'member.removed', 'user', p_user_id::text);
end $$;

-- Sus páginas privadas quedan en el workspace pero inaccesibles (RLS exige ser
-- miembro); si vuelve a unirse, las recupera.
create function public.leave_workspace(p_workspace_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.workspace_role;
begin
  v_role := private.assert_role(p_workspace_id, array['owner', 'admin', 'member']::public.workspace_role[]);
  if v_role = 'owner' then
    raise exception 'owner_cannot_leave' using errcode = 'P0001';
  end if;
  delete from public.workspace_members where workspace_id = p_workspace_id and user_id = auth.uid();
  perform private.audit(p_workspace_id, 'member.left', 'user', auth.uid()::text);
end $$;

create function public.transfer_ownership(p_workspace_id uuid, p_new_owner_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_role(p_workspace_id, array['owner']::public.workspace_role[]);
  if p_new_owner_id = auth.uid() then
    raise exception 'already_owner' using errcode = 'P0001';
  end if;
  update public.workspace_members set role = 'owner'
   where workspace_id = p_workspace_id and user_id = p_new_owner_id;
  if not found then
    raise exception 'member_not_found' using errcode = 'P0001';
  end if;
  update public.workspace_members set role = 'admin'
   where workspace_id = p_workspace_id and user_id = auth.uid();
  perform private.audit(p_workspace_id, 'workspace.ownership_transferred', 'user', p_new_owner_id::text);
end $$;

-- Borrado definitivo (con todo su contenido). Exige escribir el slug como
-- confirmación y que no haya una suscripción en vigor (se cancela antes, Fase 6).
create function public.delete_workspace(p_workspace_id uuid, p_confirmation text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_slug text;
begin
  perform private.assert_role(p_workspace_id, array['owner']::public.workspace_role[]);
  select w.slug into v_slug from public.workspaces w where w.id = p_workspace_id for update;
  if p_confirmation is distinct from v_slug then
    raise exception 'confirmation_mismatch' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.subscriptions s
              where s.workspace_id = p_workspace_id
                and s.status in ('active', 'trialing', 'past_due', 'unpaid', 'paused')) then
    raise exception 'workspace_has_active_subscription' using errcode = 'P0001';
  end if;
  delete from public.workspaces where id = p_workspace_id;
end $$;

-- -----------------------------------------------------------------------------
-- 4. Papelera y búsqueda (security invoker: se aplica RLS del usuario)
-- -----------------------------------------------------------------------------

-- Restaura una página y lo que se archivó con ella. Si su padre sigue en la
-- papelera, la página vuelve a la raíz de su sección.
create function public.restore_page(p_page_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_page            public.pages;
  v_parent_archived boolean;
begin
  select * into v_page from public.pages where id = p_page_id;
  if not found then
    raise exception 'page_not_found' using errcode = 'P0001';
  end if;
  if v_page.archived_at is null then
    return;
  end if;
  select pp.archived_at is not null into v_parent_archived
    from public.pages pp where pp.id = v_page.parent_id;
  if coalesce(v_parent_archived, false) then
    if v_page.database_id is not null then
      raise exception 'restore_parent_first' using errcode = 'P0001';
    end if;
    update public.pages set archived_at = null, archived_by = null, parent_id = null
     where id = p_page_id;
  else
    update public.pages set archived_at = null, archived_by = null where id = p_page_id;
  end if;
end $$;

-- Entradas de la papelera: raíces de cada subárbol archivado.
create function public.list_trash(p_workspace_id uuid)
returns table (
  id uuid, title text, icon text, kind public.page_kind, parent_id uuid,
  private_owner_id uuid, database_id uuid, archived_at timestamptz, archived_by uuid
)
language sql stable security invoker set search_path = '' as $$
  select p.id, p.title, p.icon, p.kind, p.parent_id, p.private_owner_id, p.database_id,
         p.archived_at, p.archived_by
    from public.pages p
    left join public.pages pp on pp.id = p.parent_id
   where p.workspace_id = p_workspace_id
     and p.archived_at is not null
     and (pp.id is null or pp.archived_at is null or pp.archived_at <> p.archived_at)
   order by p.archived_at desc
   limit 500
$$;

-- Búsqueda rápida por título (Cmd/Ctrl+K): sin acentos ni mayúsculas, por
-- trigramas. Con la consulta vacía devuelve las páginas editadas recientemente.
create function public.search_pages(p_workspace_id uuid, p_query text, p_limit integer default 20)
returns table (
  id uuid, title text, icon text, kind public.page_kind, parent_id uuid,
  private_owner_id uuid, database_id uuid, updated_at timestamptz
)
language sql stable security invoker set search_path = '' as $$
  with q as (
    select lower(private.immutable_unaccent(btrim(coalesce(p_query, '')))) as term
  ), pattern as (
    select q.term,
           '%' || replace(replace(replace(q.term, '\', '\\'), '%', '\%'), '_', '\_') || '%' as like_term
      from q
  )
  select p.id, p.title, p.icon, p.kind, p.parent_id, p.private_owner_id, p.database_id, p.updated_at
    from public.pages p, pattern
   where p.workspace_id = p_workspace_id
     and p.archived_at is null
     and (pattern.term = '' or private.immutable_unaccent(p.title) ilike pattern.like_term)
   order by case when pattern.term = '' then 0
                 else extensions.similarity(lower(private.immutable_unaccent(p.title)), pattern.term) end desc,
            p.updated_at desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50)
$$;

-- -----------------------------------------------------------------------------
-- 5. Privilegios de las RPC
-- -----------------------------------------------------------------------------
revoke all on function public.create_invitation(uuid, text, public.workspace_role) from public, anon;
revoke all on function public.get_invitation(text) from public, anon;
revoke all on function public.accept_invitation(text) from public, anon;
revoke all on function public.set_member_role(uuid, uuid, public.workspace_role) from public, anon;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
revoke all on function public.leave_workspace(uuid) from public, anon;
revoke all on function public.transfer_ownership(uuid, uuid) from public, anon;
revoke all on function public.delete_workspace(uuid, text) from public, anon;
revoke all on function public.restore_page(uuid) from public, anon;
revoke all on function public.list_trash(uuid) from public, anon;
revoke all on function public.search_pages(uuid, text, integer) from public, anon;

grant execute on function public.create_invitation(uuid, text, public.workspace_role) to authenticated;
grant execute on function public.get_invitation(text) to authenticated;
grant execute on function public.accept_invitation(text) to authenticated;
grant execute on function public.set_member_role(uuid, uuid, public.workspace_role) to authenticated;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
grant execute on function public.leave_workspace(uuid) to authenticated;
grant execute on function public.transfer_ownership(uuid, uuid) to authenticated;
grant execute on function public.delete_workspace(uuid, text) to authenticated;
grant execute on function public.restore_page(uuid) to authenticated;
grant execute on function public.list_trash(uuid) to authenticated;
grant execute on function public.search_pages(uuid, text, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. Tareas programadas (pg_cron)
-- -----------------------------------------------------------------------------
-- Purga de la papelera a los 30 días: se borran las raíces de los subárboles
-- archivados (los descendientes caen por ON DELETE CASCADE).
create function private.purge_trash(p_older_than interval default interval '30 days') returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from public.pages p
   where p.archived_at < now() - p_older_than
     and not exists (select 1 from public.pages pp
                      where pp.id = p.parent_id and pp.archived_at < now() - p_older_than);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

create function private.purge_expired_invitations() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_count integer;
begin
  delete from public.workspace_invitations
   where expires_at < now() - interval '30 days'
      or accepted_at < now() - interval '30 days';
  get diagnostics v_count = row_count;
  return v_count;
end $$;

revoke all on function private.purge_trash(interval) from public, anon, authenticated;
revoke all on function private.purge_expired_invitations() from public, anon, authenticated;

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('purge-trash', '17 3 * * *', 'select private.purge_trash()');
select cron.schedule('purge-expired-invitations', '23 3 * * *', 'select private.purge_expired_invitations()');
