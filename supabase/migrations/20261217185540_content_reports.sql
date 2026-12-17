-- Denuncias de contenido (requisito de Google Play para apps con IA generativa y con
-- contenido que los usuarios comparten): cualquiera puede denunciar una página publicada
-- en la web y los usuarios con sesión pueden informar de una respuesta de la IA.
-- Solo las lee el equipo (service_role); los clientes únicamente las crean por la RPC.

create table public.content_reports (
  id            uuid primary key default gen_random_uuid(),
  kind          text not null check (kind in ('published_page', 'ai_response')),
  page_id       uuid references public.pages (id) on delete set null,
  workspace_id  uuid references public.workspaces (id) on delete set null,
  reporter_id   uuid references auth.users (id) on delete set null,
  reason        text not null check (reason in ('offensive', 'harmful', 'illegal', 'spam', 'other')),
  details       text check (details is null or char_length(details) <= 2000),
  -- Texto de la respuesta de la IA denunciada (no se guarda en ningún otro sitio).
  excerpt       text check (excerpt is null or char_length(excerpt) <= 8000),
  created_at    timestamptz not null default now(),
  check (kind <> 'ai_response' or excerpt is not null),
  check (kind <> 'published_page' or page_id is not null)
);
create index content_reports_created_idx on public.content_reports (created_at desc);
create index content_reports_page_idx on public.content_reports (page_id);
create index content_reports_workspace_idx on public.content_reports (workspace_id);
create index content_reports_reporter_idx on public.content_reports (reporter_id);

-- RLS sin políticas: anon y authenticated no leen ni escriben la tabla directamente.
alter table public.content_reports enable row level security;
revoke all on public.content_reports from anon, authenticated;

-- p_token: enlace público de la página (kind = 'published_page'); p_page_id: subpágina
-- publicada bajo ese enlace o página donde se pidió la IA; p_workspace_id: espacio del chat.
create function public.report_content(
  p_kind text,
  p_reason text,
  p_details text default null,
  p_token text default null,
  p_page_id uuid default null,
  p_workspace_id uuid default null,
  p_excerpt text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_page uuid;
  v_workspace uuid;
  v_details text := nullif(btrim(coalesce(p_details, '')), '');
  v_id uuid;
begin
  if p_reason is null or p_reason not in ('offensive', 'harmful', 'illegal', 'spam', 'other')
     or char_length(coalesce(v_details, '')) > 2000 then
    raise exception 'validation' using errcode = 'P0001';
  end if;

  if p_kind = 'published_page' then
    select p.id, p.workspace_id into v_page, v_workspace
      from public.share_links l
      join public.pages p on p.id = coalesce(p_page_id, l.page_id)
     where l.token = p_token
       and l.allow_anonymous
       and (l.expires_at is null or l.expires_at > now())
       and p.path @> array[l.page_id]
       and p.archived_at is null;
    if v_page is null then
      raise exception 'invalid_share_link' using errcode = 'P0001';
    end if;
  elsif p_kind = 'ai_response' then
    if v_uid is null then
      raise exception 'not_authenticated' using errcode = 'P0001';
    end if;
    if p_excerpt is null or btrim(p_excerpt) = '' or char_length(p_excerpt) > 8000 then
      raise exception 'validation' using errcode = 'P0001';
    end if;
    if p_page_id is not null then
      if private.page_access_by_id(p_page_id) is null then
        raise exception 'page_not_found' using errcode = 'P0001';
      end if;
      v_page := p_page_id;
      select p.workspace_id into v_workspace from public.pages p where p.id = p_page_id;
    elsif p_workspace_id is not null then
      if p_workspace_id not in (select private.my_workspace_ids()) then
        raise exception 'forbidden' using errcode = 'P0001';
      end if;
      v_workspace := p_workspace_id;
    end if;
  else
    raise exception 'validation' using errcode = 'P0001';
  end if;

  insert into public.content_reports (kind, page_id, workspace_id, reporter_id, reason, details, excerpt)
  values (p_kind, v_page, v_workspace, v_uid, p_reason, v_details,
          case when p_kind = 'ai_response' then p_excerpt end)
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.report_content(text, text, text, text, uuid, uuid, text) from public;
grant execute on function public.report_content(text, text, text, text, uuid, uuid, text)
  to anon, authenticated;
