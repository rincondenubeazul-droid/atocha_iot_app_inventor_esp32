-- =============================================================================
-- Fase 4 · Acceso de invitados
-- Un invitado (alguien con acceso a una página sin ser miembro de su espacio de
-- trabajo) abre la página en /p/<id>. La interfaz necesita saber su nivel de
-- acceso (para abrirla en solo lectura) y qué páginas se han compartido con él.
-- La BD sigue aplicando los permisos por RLS: esto solo informa a la interfaz.
-- =============================================================================

-- Nivel de acceso del usuario actual sobre una página (null = ninguno).
create function public.my_page_access(p_page_id uuid) returns public.page_access
language sql stable security invoker set search_path = '' as $$
  select private.page_access_by_id(p_page_id)
$$;
revoke execute on function public.my_page_access(uuid) from public, anon;
grant execute on function public.my_page_access(uuid) to authenticated;

-- Páginas compartidas directamente con el usuario actual (por email o enlace),
-- con el nombre de su espacio de trabajo. No incluye las de espacios de los que
-- ya es miembro (las ve en su barra lateral) ni las que están en la papelera.
create function public.list_shared_with_me()
returns table (
  id             uuid,
  title          text,
  icon           text,
  kind           public.page_kind,
  access         public.page_access,
  workspace_name text,
  shared_at      timestamptz
)
language sql stable security definer set search_path = '' as $$
  select p.id, p.title, p.icon, p.kind, pm.access, w.name, pm.created_at
    from public.page_members pm
    join public.pages p on p.id = pm.page_id
    join public.workspaces w on w.id = p.workspace_id
   where pm.user_id = (select auth.uid())
     and p.archived_at is null
     and not exists (select 1 from public.workspace_members m
                      where m.workspace_id = p.workspace_id
                        and m.user_id = (select auth.uid()))
   order by pm.created_at desc, p.id
   limit 200
$$;
revoke execute on function public.list_shared_with_me() from public, anon;
grant execute on function public.list_shared_with_me() to authenticated;
