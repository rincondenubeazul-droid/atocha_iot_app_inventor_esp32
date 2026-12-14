-- =============================================================================
-- Datos de demostración SOLO para desarrollo local y E2E (`supabase db reset`).
-- Nunca se aplica en staging ni en producción.
--
-- Cuentas (contraseña de ambas: Demo-12345):
--   ana@demo.local    owner del workspace "Demo" (slug: demo)
--   bruno@demo.local  member del workspace "Demo"
-- =============================================================================

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
  confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, reauthentication_token, phone_change, phone_change_token
)
select '00000000-0000-0000-0000-000000000000', u.id, 'authenticated', 'authenticated', u.email,
       extensions.crypt('Demo-12345', extensions.gen_salt('bf')), now(),
       '{"provider":"email","providers":["email"]}'::jsonb,
       jsonb_build_object('full_name', u.full_name, 'terms_version', '2026-12', 'privacy_version', '2026-12'),
       now(), now(), '', '', '', '', '', '', '', ''
  from (values
    ('d0000000-0000-4000-8000-00000000000a'::uuid, 'ana@demo.local', 'Ana Demo'),
    ('d0000000-0000-4000-8000-00000000000b'::uuid, 'bruno@demo.local', 'Bruno Demo')
  ) as u (id, email, full_name);

insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
  from auth.users u
 where u.email in ('ana@demo.local', 'bruno@demo.local');

-- Workspace de demo con un pequeño árbol de páginas.
insert into public.workspaces (id, name, slug, created_by)
values ('d1000000-0000-4000-8000-000000000001', 'Demo', 'demo', 'd0000000-0000-4000-8000-00000000000a');

insert into public.workspace_members (workspace_id, user_id, role) values
  ('d1000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-00000000000a', 'owner'),
  ('d1000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-00000000000b', 'member');

insert into public.pages (id, workspace_id, parent_id, title, icon, position, created_by)
values ('d2000000-0000-4000-8000-000000000001', 'd1000000-0000-4000-8000-000000000001', null,
        'Bienvenida', '👋', 'a0', 'd0000000-0000-4000-8000-00000000000a');
insert into public.pages (id, workspace_id, parent_id, title, icon, position, created_by)
values ('d2000000-0000-4000-8000-000000000002', 'd1000000-0000-4000-8000-000000000001',
        'd2000000-0000-4000-8000-000000000001', 'Primeros pasos', '🚀', 'a0', 'd0000000-0000-4000-8000-00000000000a');
insert into public.pages (id, workspace_id, parent_id, title, icon, position, created_by)
values ('d2000000-0000-4000-8000-000000000003', 'd1000000-0000-4000-8000-000000000001', null,
        'Notas de reuniones', '🗒️', 'a1', 'd0000000-0000-4000-8000-00000000000a');
insert into public.pages (id, workspace_id, parent_id, private_owner_id, title, icon, position, created_by)
values ('d2000000-0000-4000-8000-000000000004', 'd1000000-0000-4000-8000-000000000001', null,
        'd0000000-0000-4000-8000-00000000000a', 'Mis ideas', '💡', 'a0', 'd0000000-0000-4000-8000-00000000000a');
