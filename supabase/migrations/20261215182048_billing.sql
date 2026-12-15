-- Fase 6: facturación con Stripe.
-- Solo el servidor (secret key) escribe: el webhook registra cada evento una vez,
-- guarda el cliente y la suscripción, y el plan del workspace se deriva de ella.

-- Momento (event.created) del último evento de Stripe aplicado a la suscripción:
-- los eventos pueden llegar desordenados y uno antiguo no debe pisar a uno nuevo.
alter table public.subscriptions add column stripe_updated_at timestamptz;

-- -----------------------------------------------------------------------------
-- Idempotencia de webhooks
-- -----------------------------------------------------------------------------
-- 'new': hay que procesarlo · 'duplicate': ya se procesó · 'busy': otro intento
-- lo está procesando ahora mismo (Stripe lo reintentará).
create function public.billing_claim_event(p_event_id text, p_type text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_event private.stripe_events%rowtype;
begin
  if p_event_id is null or p_event_id !~ '^evt_[A-Za-z0-9_]+$' then
    raise exception 'validation' using errcode = 'P0001';
  end if;
  insert into private.stripe_events (id, type) values (p_event_id, left(p_type, 100))
  on conflict (id) do nothing;
  if found then
    return 'new';
  end if;

  select * into v_event from private.stripe_events e where e.id = p_event_id for update;
  if v_event.processed_at is not null then
    return 'duplicate';
  end if;
  if v_event.error is null and v_event.received_at > now() - interval '2 minutes' then
    return 'busy';
  end if;
  -- Un intento anterior falló o se quedó a medias: se vuelve a procesar.
  update private.stripe_events
     set received_at = now(), error = null
   where id = p_event_id;
  return 'new';
end $$;

create function public.billing_finish_event(p_event_id text, p_error text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update private.stripe_events
     set processed_at = case when p_error is null then now() end,
         error = left(p_error, 500)
   where id = p_event_id;
end $$;

-- -----------------------------------------------------------------------------
-- Plan del workspace: Pro mientras haya una suscripción activa, en prueba o con
-- un pago pendiente (Stripe sigue reintentando el cobro); si no, Free.
-- -----------------------------------------------------------------------------
create function private.refresh_workspace_plan(p_workspace_id uuid)
returns public.plan_tier
language plpgsql security definer set search_path = '' as $$
declare
  v_plan public.plan_tier;
begin
  v_plan := case
    when exists (select 1 from public.subscriptions s
                  where s.workspace_id = p_workspace_id
                    and s.status in ('active', 'trialing', 'past_due'))
    then 'pro'::public.plan_tier else 'free'::public.plan_tier end;
  update public.workspaces w set plan = v_plan
   where w.id = p_workspace_id and w.plan is distinct from v_plan;
  return v_plan;
end $$;
revoke all on function private.refresh_workspace_plan(uuid) from public, anon, authenticated;

create function public.billing_link_customer(p_workspace_id uuid, p_customer_id text)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_customer_id is null or p_customer_id !~ '^cus_[A-Za-z0-9]+$' then
    raise exception 'validation' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.workspaces w where w.id = p_workspace_id) then
    return false;
  end if;
  insert into public.billing_customers (workspace_id, stripe_customer_id)
  values (p_workspace_id, p_customer_id)
  on conflict (workspace_id) do update set stripe_customer_id = excluded.stripe_customer_id;
  return true;
end $$;

-- Guarda el estado de una suscripción tal como lo envía Stripe y recalcula el
-- plan. Devuelve false si el workspace ya no existe o el evento es más antiguo
-- que el último aplicado.
create function public.billing_sync_subscription(
  p_workspace_id          uuid,
  p_subscription_id       text,
  p_customer_id           text,
  p_status                public.subscription_status,
  p_price_id              text,
  p_quantity              integer,
  p_cancel_at_period_end  boolean,
  p_current_period_end    timestamptz,
  p_trial_end             timestamptz,
  p_canceled_at           timestamptz,
  p_event_at              timestamptz
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_applied boolean;
begin
  if p_subscription_id is null or p_subscription_id !~ '^sub_[A-Za-z0-9]+$'
     or p_price_id is null or p_price_id = '' or p_event_at is null then
    raise exception 'validation' using errcode = 'P0001';
  end if;
  if not public.billing_link_customer(p_workspace_id, p_customer_id) then
    return false;
  end if;

  insert into public.subscriptions as s (
    id, workspace_id, stripe_customer_id, status, price_id, quantity,
    cancel_at_period_end, current_period_end, trial_end, canceled_at, stripe_updated_at
  ) values (
    p_subscription_id, p_workspace_id, p_customer_id, p_status, p_price_id,
    greatest(coalesce(p_quantity, 1), 1), coalesce(p_cancel_at_period_end, false),
    p_current_period_end, p_trial_end, p_canceled_at, p_event_at
  )
  on conflict (id) do update set
    status               = excluded.status,
    price_id             = excluded.price_id,
    quantity             = excluded.quantity,
    cancel_at_period_end = excluded.cancel_at_period_end,
    current_period_end   = excluded.current_period_end,
    trial_end            = excluded.trial_end,
    canceled_at          = excluded.canceled_at,
    stripe_updated_at    = excluded.stripe_updated_at
  where s.workspace_id = excluded.workspace_id
    and (s.stripe_updated_at is null or s.stripe_updated_at <= excluded.stripe_updated_at);
  v_applied := found;

  perform private.refresh_workspace_plan(p_workspace_id);
  return v_applied;
end $$;

-- Estado de facturación para la pantalla de ajustes (owner/admin del workspace).
create function public.get_billing_status(p_workspace_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_result jsonb;
begin
  perform private.assert_role(p_workspace_id, array['owner', 'admin']::public.workspace_role[]);
  select jsonb_build_object(
    'plan', w.plan,
    'has_customer', exists (select 1 from public.billing_customers b where b.workspace_id = w.id),
    'members', (select count(*) from public.workspace_members m where m.workspace_id = w.id),
    'subscription', (
      select jsonb_build_object(
        'status', s.status,
        'price_id', s.price_id,
        'quantity', s.quantity,
        'cancel_at_period_end', s.cancel_at_period_end,
        'current_period_end', s.current_period_end,
        'trial_end', s.trial_end
      )
      from public.subscriptions s
      where s.workspace_id = w.id
      order by (s.status in ('active', 'trialing', 'past_due', 'unpaid', 'paused')) desc,
               s.created_at desc
      limit 1
    )
  ) into v_result
  from public.workspaces w where w.id = p_workspace_id;
  return v_result;
end $$;

revoke all on function public.billing_claim_event(text, text) from public, anon, authenticated;
revoke all on function public.billing_finish_event(text, text) from public, anon, authenticated;
revoke all on function public.billing_link_customer(uuid, text) from public, anon, authenticated;
revoke all on function public.billing_sync_subscription(
  uuid, text, text, public.subscription_status, text, integer, boolean,
  timestamptz, timestamptz, timestamptz, timestamptz
) from public, anon, authenticated;
grant execute on function public.billing_claim_event(text, text) to service_role;
grant execute on function public.billing_finish_event(text, text) to service_role;
grant execute on function public.billing_link_customer(uuid, text) to service_role;
grant execute on function public.billing_sync_subscription(
  uuid, text, text, public.subscription_status, text, integer, boolean,
  timestamptz, timestamptz, timestamptz, timestamptz
) to service_role;

revoke all on function public.get_billing_status(uuid) from public, anon;
grant execute on function public.get_billing_status(uuid) to authenticated;
