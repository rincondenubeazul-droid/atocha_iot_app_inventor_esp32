-- Fase 7: borrado de cuenta (RGPD, art. 17).
--
-- Borra en una transacción los espacios de trabajo de los que el usuario es el
-- único miembro, sus páginas privadas en el resto y su usuario de auth (lo
-- demás cae por las claves foráneas: miembros, accesos, conversaciones de IA…;
-- lo que escribió en espacios compartidos queda con el autor a null).
-- Devuelve las rutas de Storage que hay que borrar: la tabla storage.objects
-- no admite borrados directos, así que lo hace la app con la API de Storage.

create function public.delete_my_account(p_confirmation text) returns text[]
language plpgsql security definer set search_path = '' as $$
declare
  v_uid        uuid := (select auth.uid());
  v_email      text;
  v_workspaces uuid[];
  v_paths      text[];
begin
  if v_uid is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  select p.email::text into v_email from public.profiles p where p.id = v_uid;
  if p_confirmation is null or lower(btrim(p_confirmation)) is distinct from lower(v_email) then
    raise exception 'confirmation_mismatch' using errcode = 'P0001';
  end if;

  -- Un espacio con más miembros se transfiere o se elimina antes (no se borra
  -- el trabajo de otras personas por accidente).
  if exists (
    select 1 from public.workspace_members m
     where m.user_id = v_uid and m.role = 'owner'
       and exists (select 1 from public.workspace_members o
                    where o.workspace_id = m.workspace_id and o.user_id <> v_uid)
  ) then
    raise exception 'account_owns_shared_workspaces' using errcode = 'P0001';
  end if;

  select coalesce(array_agg(m.workspace_id), '{}') into v_workspaces
    from public.workspace_members m
   where m.user_id = v_uid and m.role = 'owner';

  if exists (select 1 from public.subscriptions s
              where s.workspace_id = any (v_workspaces)
                and s.status in ('active', 'trialing', 'past_due', 'unpaid', 'paused')) then
    raise exception 'workspace_has_active_subscription' using errcode = 'P0001';
  end if;

  -- Archivos de sus espacios y de sus páginas privadas en espacios ajenos.
  select coalesce(array_agg(f.object_path), '{}') into v_paths
    from public.files f
   where f.workspace_id = any (v_workspaces)
      or f.page_id in (select p.id from public.pages p where p.private_owner_id = v_uid);

  delete from public.files f
   where f.page_id in (select p.id from public.pages p where p.private_owner_id = v_uid);
  delete from public.workspaces w where w.id = any (v_workspaces);
  delete from auth.users u where u.id = v_uid;
  return v_paths;
end $$;

revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
