-- =============================================================================
-- Uso del plan de un workspace (Fase 1).
-- Las páginas privadas de otros miembros no son visibles por RLS, así que el
-- recuento que aplica el límite (private.enforce_page_limit) se expone aquí,
-- solo como cifras agregadas y solo a miembros del workspace.
-- =============================================================================

create function public.get_workspace_usage(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan    public.plan_tier;
  v_limits  public.plan_limits;
begin
  if (select auth.uid()) is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if private.workspace_role_of(p_workspace_id) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select w.plan into v_plan from public.workspaces w where w.id = p_workspace_id;
  select * into v_limits from public.plan_limits pl where pl.plan = v_plan;

  return jsonb_build_object(
    'plan', v_plan,
    'pages', (select count(*) from public.pages p where p.workspace_id = p_workspace_id),
    'members', (select count(*) from public.workspace_members m where m.workspace_id = p_workspace_id),
    'pending_invitations', (
      select count(*) from public.workspace_invitations i
       where i.workspace_id = p_workspace_id and i.accepted_at is null and i.expires_at > now()),
    'max_pages', v_limits.max_pages,
    'max_members', v_limits.max_members
  );
end $$;

revoke all on function public.get_workspace_usage(uuid) from public, anon;
grant execute on function public.get_workspace_usage(uuid) to authenticated;
