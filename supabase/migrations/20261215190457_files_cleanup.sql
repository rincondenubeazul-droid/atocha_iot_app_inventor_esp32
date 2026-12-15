-- Fase 7: limpieza programada de archivos.
--
-- La llama el trabajo programado `/api/cron/cleanup-files` con la clave secreta
-- (service_role). Borra las filas de public.files que ya no sirven y devuelve las
-- rutas de Storage que hay que borrar (la app las borra con la API de Storage:
-- storage.objects no admite DELETE directo). Si el borrado en Storage fallara,
-- el objeto queda huérfano y lo recoge la siguiente pasada.
--
--   1. Subidas sin confirmar (uploaded_at nulo) de hace más de 1 día.
--   2. Archivos confirmados de hace más de 7 días que ninguna página del workspace
--      usa (ni en el contenido ni como portada): imágenes quitadas del documento,
--      páginas borradas de la papelera (page_id queda nulo). Las páginas de la
--      papelera conservan su contenido, así que sus imágenes se mantienen.
--   3. Objetos del bucket sin fila en public.files de hace más de 1 día
--      (workspaces borrados, borrados de Storage fallidos).

create index if not exists page_contents_workspace_idx on public.page_contents (workspace_id);
create index if not exists files_unconfirmed_idx on public.files (created_at) where uploaded_at is null;

create function public.cleanup_orphan_files(p_limit integer default 500)
returns table (object_path text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 1000);
begin
  return query
  with candidates as (
    select f.id
      from public.files f
     where (f.uploaded_at is null and f.created_at < now() - interval '1 day')
        or (f.uploaded_at is not null
            and f.created_at < now() - interval '7 days'
            and not exists (
              select 1 from public.pages p
               where p.workspace_id = f.workspace_id
                 and p.cover_url = '/api/files/' || f.id::text)
            and not exists (
              select 1 from public.page_contents pc
               where pc.workspace_id = f.workspace_id
                 and strpos(pc.blocks::text, '/api/files/' || f.id::text) > 0))
     order by f.created_at
     limit v_limit
       for update of f skip locked
  ),
  deleted as (
    delete from public.files f
     using candidates c
     where f.id = c.id
    returning f.object_path
  )
  select d.object_path from deleted d
  union all
  (select o.name
     from storage.objects o
    where o.bucket_id = 'workspace-files'
      and o.created_at < now() - interval '1 day'
      and not exists (select 1 from public.files f where f.object_path = o.name)
    order by o.created_at
    limit v_limit);
end $$;

revoke execute on function public.cleanup_orphan_files(integer) from public, anon, authenticated;
grant execute on function public.cleanup_orphan_files(integer) to service_role;
