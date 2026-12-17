-- Fase 6: webhooks idempotentes de Stripe, suscripciones y plan del workspace.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'ana@example.test', '{"full_name": "Ana"}'),
  ('00000000-0000-0000-0000-0000000000c3', 'carla@example.test', '{"full_name": "Carla"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'beto@example.test', '{"full_name": "Beto"}');

create schema tst;
grant usage on schema tst to public;
create function tst.login(p_uid text) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
$$;
grant execute on function tst.login(text) to public;
create table tst.vals (k text primary key, v text);
grant all on tst.vals to public;
create function tst.get(p_k text) returns uuid language sql as $$ select v::uuid from tst.vals where k = p_k $$;
grant execute on function tst.get(text) to public;

-- ana: propietaria de «Equipo»; carla: miembro; beto: sin acceso.
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
insert into tst.vals values ('ws', public.create_workspace('Equipo')::text);
reset role;
insert into public.workspace_members (workspace_id, user_id, role)
values (tst.get('ws'), '00000000-0000-0000-0000-0000000000c3', 'member');

-- -----------------------------------------------------------------------------
-- Privilegios: solo el servidor escribe la facturación
-- -----------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.billing_claim_event(text, text)', 'execute'),
          'users cannot claim webhook events');
select ok(not has_function_privilege('authenticated', 'public.billing_finish_event(text, text)', 'execute'),
          'users cannot finish webhook events');
select ok(not has_function_privilege('authenticated', 'public.billing_link_customer(uuid, text)', 'execute'),
          'users cannot link a Stripe customer');
select ok(not has_function_privilege('authenticated',
          'public.billing_sync_subscription(uuid, text, text, public.subscription_status, text, integer, boolean, timestamptz, timestamptz, timestamptz, timestamptz)',
          'execute'), 'users cannot write subscriptions');
select ok(not has_function_privilege('anon', 'public.get_billing_status(uuid)', 'execute'),
          'anonymous visitors cannot read billing');
select ok(not has_column_privilege('authenticated', 'public.workspaces', 'plan', 'update'),
          'users cannot change the plan');

-- -----------------------------------------------------------------------------
-- Idempotencia de eventos
-- -----------------------------------------------------------------------------
select is(public.billing_claim_event('evt_1', 'customer.subscription.created'), 'new', 'a new event is processed');
select is(public.billing_claim_event('evt_1', 'customer.subscription.created'), 'busy',
          'the same event in flight is not processed twice');
select public.billing_finish_event('evt_1');
select is(public.billing_claim_event('evt_1', 'customer.subscription.created'), 'duplicate',
          'a processed event is skipped');
select public.billing_claim_event('evt_2', 'invoice.paid');
select public.billing_finish_event('evt_2', 'boom');
select is(public.billing_claim_event('evt_2', 'invoice.paid'), 'new', 'a failed event is retried');
select throws_ok($$ select public.billing_claim_event('nope', 'x') $$, 'P0001', 'validation',
                 'event ids are validated');

-- -----------------------------------------------------------------------------
-- Suscripción y plan
-- -----------------------------------------------------------------------------
select ok(public.billing_sync_subscription(tst.get('ws'), 'sub_A1', 'cus_A1', 'active', 'price_month', 2,
          false, now() + interval '30 days', null, null, '2026-12-15 10:00+00'), 'an active subscription is stored');
select is((select plan from public.workspaces where id = tst.get('ws')), 'pro'::public.plan_tier,
          'an active subscription makes the workspace Pro');
select is((select stripe_customer_id from public.billing_customers where workspace_id = tst.get('ws')), 'cus_A1',
          'the customer is linked to the workspace');
select is((select max_members from public.plan_limits where plan = 'pro'), null::integer,
          'Pro has no member limit (sanity)');

select ok(not public.billing_sync_subscription(tst.get('ws'), 'sub_A1', 'cus_A1', 'canceled', 'price_month', 2,
          false, null, null, now(), '2026-12-15 09:00+00'), 'an older event does not overwrite a newer one');
select is((select status from public.subscriptions where id = 'sub_A1'), 'active'::public.subscription_status,
          'the newer state is kept');

select ok(public.billing_sync_subscription(tst.get('ws'), 'sub_A1', 'cus_A1', 'past_due', 'price_month', 2,
          false, now() + interval '30 days', null, null, '2026-12-15 11:00+00'), 'a failed payment is stored');
select is((select plan from public.workspaces where id = tst.get('ws')), 'pro'::public.plan_tier,
          'past due keeps Pro while Stripe retries');

select ok(public.billing_sync_subscription(tst.get('ws'), 'sub_A1', 'cus_A1', 'canceled', 'price_month', 2,
          false, null, null, now(), '2026-12-15 12:00+00'), 'a cancellation is stored');
select is((select plan from public.workspaces where id = tst.get('ws')), 'free'::public.plan_tier,
          'a canceled subscription returns the workspace to Free');

select ok(not public.billing_sync_subscription('00000000-0000-0000-0000-00000000dead', 'sub_Z9', 'cus_Z9',
          'active', 'price_month', 1, false, null, null, null, now()), 'events of deleted workspaces are ignored');
select throws_ok($$ select public.billing_sync_subscription(tst.get('ws'), 'bad', 'cus_A1', 'active', 'p', 1,
          false, null, null, null, now()) $$, 'P0001', 'validation', 'subscription ids are validated');

-- -----------------------------------------------------------------------------
-- Lectura del estado (owner/admin)
-- -----------------------------------------------------------------------------
set local role authenticated;
select tst.login('00000000-0000-0000-0000-0000000000a1');
select is(public.get_billing_status(tst.get('ws')) ->> 'plan', 'free', 'the owner reads the plan');
select is((public.get_billing_status(tst.get('ws')) ->> 'members')::int, 2, 'the owner reads the seats');
select is(public.get_billing_status(tst.get('ws')) -> 'subscription' ->> 'status', 'canceled',
          'the owner reads the last subscription');
select is((select count(*)::int from public.subscriptions), 1, 'the owner sees the workspace subscription');
select tst.login('00000000-0000-0000-0000-0000000000c3');
select throws_ok($$ select public.get_billing_status(tst.get('ws')) $$, '42501', null,
                 'members cannot read billing');
select is((select count(*)::int from public.subscriptions), 0, 'members do not see subscriptions');
select tst.login('00000000-0000-0000-0000-0000000000b2');
select throws_ok($$ select public.get_billing_status(tst.get('ws')) $$, '42501', null,
                 'outsiders cannot read billing');
reset role;

select * from finish();
rollback;
