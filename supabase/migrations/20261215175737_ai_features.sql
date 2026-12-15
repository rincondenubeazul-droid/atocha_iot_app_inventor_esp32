-- =============================================================================
-- Fase 5: IA.
--
-- * Créditos: el servidor (clave secreta) reserva una estimación antes de llamar
--   a Anthropic y la ajusta después con los tokens reales. El navegador nunca
--   reserva ni devuelve créditos; solo lee el consumo agregado.
-- * Indexado: la cola `private.index_queue` (que ya rellenaba un trigger) la
--   consume el servidor por lotes; los fragmentos con su embedding se guardan de
--   una vez y solo si el texto no cambió mientras se calculaban.
-- * Búsqueda: `match_page_chunks` aplica los permisos del usuario dentro de la BD
--   y ahora devuelve el título; con pgvector >= 0.8 el filtro por workspace no
--   recorta resultados (`hnsw.iterative_scan`). Sin embeddings (sin clave de
--   Voyage) se usa la búsqueda de texto `match_pages_by_text`.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Créditos
-- -----------------------------------------------------------------------------
create function public.ai_reserve_credits(p_workspace_id uuid, p_credits integer)
returns integer
language sql security definer set search_path = '' as $$
  select private.reserve_ai_credits(p_workspace_id, p_credits)
$$;

-- Ajusta la reserva al coste real y deja constancia en el libro de consumo.
-- El contador nunca baja de cero; si el coste real supera la reserva, se cobra
-- aunque pase del límite (la petición ya se hizo).
create function public.ai_settle_credits(
  p_workspace_id uuid,
  p_user_id uuid,
  p_feature public.ai_feature,
  p_model text,
  p_reserved integer,
  p_credits integer,
  p_input_tokens integer,
  p_output_tokens integer,
  p_cache_read_tokens integer
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_period date := date_trunc('month', now() at time zone 'utc')::date;
begin
  if p_reserved < 0 or p_credits < 0 then
    raise exception 'credits must not be negative' using errcode = '22023';
  end if;
  insert into public.usage_counters (workspace_id, period_start, metric, value)
  values (p_workspace_id, v_period, 'ai_credits', 0)
  on conflict do nothing;
  update public.usage_counters
     set value = greatest(value + p_credits - p_reserved, 0)
   where workspace_id = p_workspace_id and period_start = v_period and metric = 'ai_credits';
  insert into public.usage_events
    (workspace_id, user_id, feature, model, input_tokens, output_tokens, cache_read_tokens, credits)
  values
    (p_workspace_id, p_user_id, p_feature, left(p_model, 100), greatest(p_input_tokens, 0),
     greatest(p_output_tokens, 0), greatest(p_cache_read_tokens, 0), p_credits);
end $$;

revoke all on function public.ai_reserve_credits(uuid, integer) from public, anon, authenticated;
revoke all on function public.ai_settle_credits(uuid, uuid, public.ai_feature, text, integer, integer, integer, integer, integer)
  from public, anon, authenticated;
grant execute on function public.ai_reserve_credits(uuid, integer) to service_role;
grant execute on function public.ai_settle_credits(uuid, uuid, public.ai_feature, text, integer, integer, integer, integer, integer)
  to service_role;
grant execute on function private.reserve_ai_credits(uuid, integer) to service_role;

-- El uso del plan incluye ahora los créditos de IA del mes en curso.
create or replace function public.get_workspace_usage(p_workspace_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_plan    public.plan_tier;
  v_limits  public.plan_limits;
  v_period  date := date_trunc('month', now() at time zone 'utc')::date;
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
    'max_members', v_limits.max_members,
    'ai_credits_used', coalesce((
      select c.value from public.usage_counters c
       where c.workspace_id = p_workspace_id and c.period_start = v_period
         and c.metric = 'ai_credits'), 0),
    'ai_credits_limit', v_limits.ai_credits_per_month,
    'ai_period_start', v_period
  );
end $$;

-- -----------------------------------------------------------------------------
-- 2. Cola de indexado
-- -----------------------------------------------------------------------------
-- Un lote reclamado no se vuelve a dar a otro proceso durante 5 minutos.
alter table private.index_queue add column claimed_at timestamptz;
create index index_queue_pending_idx on private.index_queue (enqueued_at) where attempts < 5;

create or replace function private.enqueue_index() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or new.content_hash is distinct from old.content_hash then
    insert into private.index_queue (page_id, workspace_id)
    values (new.page_id, new.workspace_id)
    on conflict (page_id) do update set enqueued_at = now(), attempts = 0, claimed_at = null;
  end if;
  return null;
end $$;

-- El título forma parte del primer fragmento: cambiarlo también reindexa.
create function private.enqueue_index_on_title() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.title is distinct from old.title then
    insert into private.index_queue (page_id, workspace_id)
    values (new.id, new.workspace_id)
    on conflict (page_id) do update set enqueued_at = now(), attempts = 0, claimed_at = null;
  end if;
  return null;
end $$;
create trigger pages_enqueue_index_on_title after update of title on public.pages
  for each row execute function private.enqueue_index_on_title();
revoke all on function private.enqueue_index_on_title() from public, anon, authenticated;

-- Reclama hasta p_limit páginas pendientes (opcionalmente de un workspace).
create function public.ai_claim_index_batch(p_limit integer, p_workspace_id uuid default null)
returns table (page_id uuid, workspace_id uuid, title text, plain_text text, content_hash text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    select q.page_id from private.index_queue q
     where q.attempts < 5
       and (q.claimed_at is null or q.claimed_at < now() - interval '5 minutes')
       and (p_workspace_id is null or q.workspace_id = p_workspace_id)
     order by q.enqueued_at
     limit least(greatest(p_limit, 1), 100)
     for update skip locked
  ), claimed as (
    update private.index_queue q
       set claimed_at = now(), attempts = q.attempts + 1
      from picked
     where q.page_id = picked.page_id
    returning q.page_id
  )
  select p.id, p.workspace_id, p.title, c.plain_text, c.content_hash
    from claimed
    join public.pages p on p.id = claimed.page_id
    join public.page_contents c on c.page_id = p.id;
end $$;

-- Sustituye los fragmentos de una página. Devuelve false (y la deja en la cola)
-- si el texto cambió desde que se reclamó.
-- p_chunks: [{"index": 0, "content": "...", "tokens": 12, "embedding": [..1024..]}]
create function public.ai_store_page_chunks(
  p_page_id uuid,
  p_content_hash text,
  p_model text,
  p_chunks jsonb,
  p_tokens integer
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_workspace_id uuid;
  v_hash text;
begin
  select c.workspace_id, c.content_hash into v_workspace_id, v_hash
    from public.page_contents c where c.page_id = p_page_id;
  if v_workspace_id is null then
    delete from private.index_queue where page_id = p_page_id;
    return false;
  end if;
  if v_hash is distinct from p_content_hash then
    update private.index_queue set claimed_at = null where page_id = p_page_id;
    return false;
  end if;
  if jsonb_typeof(p_chunks) <> 'array' or jsonb_array_length(p_chunks) > 500 then
    raise exception 'invalid chunks' using errcode = '22023';
  end if;

  delete from public.page_chunks where page_id = p_page_id;
  insert into public.page_chunks
    (page_id, workspace_id, chunk_index, content, content_hash, token_count, embedding, embedding_model)
  select p_page_id, v_workspace_id, (e->>'index')::integer, left(e->>'content', 8000), p_content_hash,
         (e->>'tokens')::integer, (e->'embedding')::text::extensions.vector(1024), left(p_model, 100)
    from jsonb_array_elements(p_chunks) e;
  delete from private.index_queue where page_id = p_page_id;

  if p_tokens > 0 then
    insert into public.usage_events (workspace_id, feature, model, input_tokens, credits)
    values (v_workspace_id, 'embed', left(p_model, 100), p_tokens, 0);
  end if;
  return true;
end $$;

-- Libera una página cuyo indexado falló (se reintenta hasta 5 veces).
create function public.ai_release_index(p_page_id uuid) returns void
language sql security definer set search_path = '' as $$
  update private.index_queue set claimed_at = null where page_id = p_page_id
$$;

revoke all on function public.ai_claim_index_batch(integer, uuid) from public, anon, authenticated;
revoke all on function public.ai_store_page_chunks(uuid, text, text, jsonb, integer) from public, anon, authenticated;
revoke all on function public.ai_release_index(uuid) from public, anon, authenticated;
grant execute on function public.ai_claim_index_batch(integer, uuid) to service_role;
grant execute on function public.ai_store_page_chunks(uuid, text, text, jsonb, integer) to service_role;
grant execute on function public.ai_release_index(uuid) to service_role;

-- -----------------------------------------------------------------------------
-- 3. Búsqueda para el chat
-- -----------------------------------------------------------------------------
drop function public.match_page_chunks(uuid, extensions.vector, integer);

-- Fragmentos más parecidos a la pregunta entre las páginas que el usuario actual
-- puede ver. La búsqueda iterativa de HNSW sigue recorriendo el índice hasta
-- reunir p_match_count filas que pasen los filtros (workspace, permisos); el
-- parámetro se fija al ejecutar (en `set` de la función exige superusuario) y
-- solo dura la transacción.
create function public.match_page_chunks(
  p_workspace_id uuid,
  p_query_embedding extensions.vector(1024),
  p_match_count integer default 12
) returns table (
  page_id uuid, chunk_index integer, content text, similarity double precision,
  title text, icon text
)
-- volatile: set_config cambia un parámetro de la transacción.
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform set_config('hnsw.iterative_scan', 'relaxed_order', true);
  return query
  select m.page_id, m.chunk_index, m.content, m.similarity, m.title, m.icon
    from (
      select c.page_id, c.chunk_index, c.content, p.title, p.icon,
             1 - (c.embedding operator(extensions.<=>) p_query_embedding) as similarity
        from public.page_chunks c
        join public.pages p on p.id = c.page_id
       where c.workspace_id = p_workspace_id
         and p.archived_at is null
         and private.page_access(p.workspace_id, p.path, p.private_owner_id) is not null
       order by c.embedding operator(extensions.<=>) p_query_embedding
       limit least(greatest(p_match_count, 1), 50)
    ) m
   order by m.similarity desc;
end $$;

-- Respaldo sin embeddings: páginas que contienen alguna de las palabras de la
-- pregunta (sin acentos, de 3 letras o más), ordenadas por relevancia.
create function public.match_pages_by_text(
  p_workspace_id uuid,
  p_query text,
  p_match_count integer default 6
) returns table (page_id uuid, content text, similarity double precision, title text, icon text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_query tsquery;
begin
  select to_tsquery('simple'::regconfig, string_agg(distinct w, ' | '))
    into v_query
    from regexp_split_to_table(
           lower(private.immutable_unaccent(left(coalesce(p_query, ''), 1000))), '[^a-z0-9ñ]+') w
   where char_length(w) >= 3;
  if v_query is null then
    return;
  end if;

  return query
  select p.id, left(c.plain_text, 4000),
         ts_rank(c.search, v_query)::double precision
           + case when to_tsvector('simple'::regconfig, private.immutable_unaccent(p.title)) @@ v_query
                  then 1 else 0 end,
         p.title, p.icon
    from public.page_contents c
    join public.pages p on p.id = c.page_id
   where c.workspace_id = p_workspace_id
     and p.archived_at is null
     and (c.search @@ v_query
          or to_tsvector('simple'::regconfig, private.immutable_unaccent(p.title)) @@ v_query)
     and private.page_access(p.workspace_id, p.path, p.private_owner_id) is not null
   order by 3 desc, p.id
   limit least(greatest(p_match_count, 1), 20);
end $$;

revoke all on function public.match_page_chunks(uuid, extensions.vector, integer) from public, anon;
revoke all on function public.match_pages_by_text(uuid, text, integer) from public, anon;
grant execute on function public.match_page_chunks(uuid, extensions.vector, integer) to authenticated;
grant execute on function public.match_pages_by_text(uuid, text, integer) to authenticated;
