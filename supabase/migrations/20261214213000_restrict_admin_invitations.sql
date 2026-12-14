-- Solo el propietario puede invitar con rol de administrador.
--
-- set_member_role ya impedía que un administrador nombrara a otros administradores,
-- pero create_invitation lo permitía por la puerta de atrás (invitar con rol 'admin').
-- Se sustituye la función manteniendo firma, privilegios y comportamiento, con la
-- comprobación añadida. create or replace conserva los grants existentes.

create or replace function public.create_invitation(
  p_workspace_id uuid,
  p_email text,
  p_role public.workspace_role default 'member'
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_email extensions.citext := lower(btrim(coalesce(p_email, '')));
  v_caller_role public.workspace_role;
  v_token text;
  v_id    uuid;
begin
  v_caller_role := private.assert_role(p_workspace_id, array['owner', 'admin']::public.workspace_role[]);
  if p_role is null or p_role = 'owner' then
    raise exception 'invalid_role' using errcode = 'P0001';
  end if;
  if p_role = 'admin' and v_caller_role <> 'owner' then
    raise exception 'insufficient_role' using errcode = 'P0001';
  end if;
  if char_length(v_email::text) > 254 or v_email::text !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'invalid_email' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.workspace_members m
               join public.profiles pr on pr.id = m.user_id
              where m.workspace_id = p_workspace_id and pr.email = v_email) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  perform private.assert_member_capacity(p_workspace_id, true, v_email);

  delete from public.workspace_invitations i
   where i.workspace_id = p_workspace_id and i.email = v_email and i.accepted_at is null;

  v_token := translate(rtrim(encode(extensions.gen_random_bytes(32), 'base64'), '='), '+/', '-_');
  insert into public.workspace_invitations (workspace_id, email, role, token_hash, invited_by)
  values (p_workspace_id, v_email, p_role, extensions.digest(v_token, 'sha256'), auth.uid())
  returning id into v_id;
  perform private.audit(p_workspace_id, 'member.invited', 'invitation', v_id::text,
                        jsonb_build_object('role', p_role));
  return v_token;
end $$;
