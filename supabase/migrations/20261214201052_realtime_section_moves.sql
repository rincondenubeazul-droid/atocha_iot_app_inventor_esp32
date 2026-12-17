-- =============================================================================
-- Realtime: al mover una página entre la sección del workspace y la privada,
-- avisar también al tema de origen. Antes solo se avisaba al de destino y los
-- demás miembros seguían viendo la página en su árbol hasta refrescar.
-- Se siguen enviando solo ids.
-- =============================================================================

create or replace function private.broadcast_page_change() returns trigger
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
  if tg_op = 'UPDATE' and old.private_owner_id is distinct from new.private_owner_id then
    perform realtime.send(
      jsonb_build_object('id', old.id, 'parent_id', old.parent_id, 'op', 'MOVED_OUT'),
      'page_changed',
      case when old.private_owner_id is null then 'ws:' || old.workspace_id
           else 'user:' || old.private_owner_id end,
      true);
  end if;
  if v_row.database_id is not null then
    perform realtime.send(jsonb_build_object('id', v_row.id, 'op', tg_op),
                          'row_changed', 'db:' || v_row.database_id, true);
  end if;
  return null;
end $$;
