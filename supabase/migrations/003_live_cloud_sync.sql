-- =============================================================================
-- LibraryOS — Live Multi-Device Cloud Sync & Mobile Super Admin RPCs
-- Target: Supabase PostgreSQL 15+
-- Enables live cross-device sync for GitHub Pages (docs/index.html) & Next.js:
--   - Unified Sign In (Super Admin, Library Owner, Staff Admin, Student)
--   - Owner Sign Up & Admin Approval Queue across devices
--   - Mobile-first Super Admin Console with permanent removal of ANY
--     Library/Owner, Staff Admin, or Student/Member
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------- 1. Global SaaS Admin Config ----------
create table if not exists public.saas_config (
  id text primary key default 'global',
  admin_login_id text not null default 'admin',
  -- Default SHA-256 hash of '123456' (rotate immediately after first mobile login)
  admin_key_hash text not null default '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92',
  updated_at timestamptz not null default timezone('utc', now())
);

insert into public.saas_config (id, admin_login_id, admin_key_hash)
values (
  'global',
  'admin',
  '8d969eef6ecad3c29a3a629280e686cf0c3f5d5a86aff3ca12020c923adc6c92'
)
on conflict (id) do nothing;

-- ---------- 2. Multi-Tenant Live Workspaces ----------
create table if not exists public.saas_tenants (
  tenant_id text primary key,
  login_id text not null unique,
  salt text not null,
  password_hash text not null,
  library_name text not null,
  owner_name text not null,
  city text not null default '',
  total_seats integer not null default 50 check (total_seats between 1 and 500),
  status text not null default 'pending_approval'
    check (status in ('pending_approval', 'active', 'blocked', 'rejected')),
  expiry_date text not null default '',
  workspace_json jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_saas_tenants_login on public.saas_tenants(login_id);
create index if not exists idx_saas_tenants_status on public.saas_tenants(status);

-- Lock down direct table access; all client calls flow through verified RPCs
alter table public.saas_config enable row level security;
alter table public.saas_tenants enable row level security;

-- Updated_at trigger
drop trigger if exists trg_saas_tenants_updated_at on public.saas_tenants;
create trigger trg_saas_tenants_updated_at
  before update on public.saas_tenants
  for each row execute function public.set_updated_at();

-- ---------- 3. Public / Auth RPCs ----------

-- List active libraries (for Student Portal dropdown)
create or replace function public.saas_list_active_libraries()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tenantId', tenant_id,
        'libraryName', library_name,
        'city', city
      )
      order by created_at desc
    ),
    '[]'::jsonb
  )
  from public.saas_tenants
  where status = 'active';
$$;

-- Register a new library owner (starts as pending_approval)
create or replace function public.saas_register_tenant(
  p_tenant_id text,
  p_login_id text,
  p_salt text,
  p_password_hash text,
  p_library_name text,
  p_owner_name text,
  p_city text,
  p_total_seats integer,
  p_expiry_date text,
  p_workspace_json jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean_login text := lower(trim(p_login_id));
begin
  if exists (select 1 from public.saas_tenants where login_id = v_clean_login) then
    return jsonb_build_object('ok', false, 'error', 'Account already exists for this mobile/email.');
  end if;

  insert into public.saas_tenants (
    tenant_id, login_id, salt, password_hash,
    library_name, owner_name, city, total_seats,
    status, expiry_date, workspace_json
  ) values (
    p_tenant_id, v_clean_login, p_salt, p_password_hash,
    trim(p_library_name), trim(p_owner_name), coalesce(trim(p_city), ''),
    greatest(1, least(500, coalesce(p_total_seats, 50))),
    'pending_approval', coalesce(p_expiry_date, ''), coalesce(p_workspace_json, '{}'::jsonb)
  );

  return jsonb_build_object('ok', true, 'tenantId', p_tenant_id, 'status', 'pending_approval');
end;
$$;

-- Fetch salt for unified Sign In (returns null if not found)
create or replace function public.saas_get_login_meta(p_login_id text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(p_login_id));
  v_row public.saas_tenants%rowtype;
  v_admin_id text;
begin
  select admin_login_id into v_admin_id from public.saas_config where id = 'global';
  if lower(trim(coalesce(v_admin_id, 'admin'))) = v_clean then
    return jsonb_build_object('found', true, 'kind', 'super_admin');
  end if;

  select * into v_row from public.saas_tenants where login_id = v_clean limit 1;
  if found then
    return jsonb_build_object(
      'found', true,
      'kind', 'owner',
      'tenantId', v_row.tenant_id,
      'salt', v_row.salt,
      'status', v_row.status
    );
  end if;

  return jsonb_build_object('found', false);
end;
$$;

-- Verify Owner login with salted SHA-256 hash
create or replace function public.saas_login_owner(p_login_id text, p_password_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(p_login_id));
  v_row public.saas_tenants%rowtype;
begin
  select * into v_row from public.saas_tenants where login_id = v_clean limit 1;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'No account found with this mobile/email.');
  end if;
  if v_row.password_hash <> p_password_hash then
    return jsonb_build_object('ok', false, 'error', 'Invalid password.');
  end if;

  return jsonb_build_object(
    'ok', true,
    'account', jsonb_build_object(
      'tenantId', v_row.tenant_id,
      'loginId', v_row.login_id,
      'libraryName', v_row.library_name,
      'ownerName', v_row.owner_name,
      'city', v_row.city,
      'totalSeats', v_row.total_seats,
      'status', v_row.status,
      'expiryDate', v_row.expiry_date,
      'createdAt', v_row.created_at
    ),
    'workspace', v_row.workspace_json
  );
end;
$$;

-- Staff Admin login across tenants (checks workspace_json->users)
create or replace function public.saas_login_staff(p_login_id text, p_pass_plain_or_hash text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_clean text := lower(trim(p_login_id));
  v_row record;
  v_user jsonb;
begin
  for v_row in select * from public.saas_tenants where status = 'active' loop
    for v_user in select * from jsonb_array_elements(coalesce(v_row.workspace_json->'users', '[]'::jsonb)) loop
      if coalesce((v_user->>'role'), '') = 'admin'
         and coalesce((v_user->>'active')::boolean, true) = true
         and (lower(trim(coalesce(v_user->>'email', ''))) = v_clean
              or regexp_replace(coalesce(v_user->>'phone', ''), '\D', '', 'g') = regexp_replace(v_clean, '\D', '', 'g'))
         and (coalesce(v_user->>'passwordHash', '') = p_pass_plain_or_hash
              or coalesce(v_user->>'passcode', '') = p_pass_plain_or_hash) then
        return jsonb_build_object(
          'ok', true,
          'staffUser', v_user,
          'account', jsonb_build_object(
            'tenantId', v_row.tenant_id,
            'loginId', v_row.login_id,
            'libraryName', v_row.library_name,
            'ownerName', v_row.owner_name,
            'city', v_row.city,
            'totalSeats', v_row.total_seats,
            'status', v_row.status,
            'expiryDate', v_row.expiry_date
          ),
          'workspace', v_row.workspace_json
        );
      end if;
    end loop;
  end loop;
  return jsonb_build_object('ok', false, 'error', 'Invalid staff admin credentials.');
end;
$$;

-- Student Portal login (10-digit WhatsApp/mobile in selected library or any active library)
create or replace function public.saas_login_student(p_tenant_id text, p_phone_digits text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_digits text := right(regexp_replace(coalesce(p_phone_digits, ''), '\D', '', 'g'), 10);
  v_row record;
  v_mem jsonb;
begin
  if length(v_digits) <> 10 then
    return jsonb_build_object('ok', false, 'error', 'Enter a valid 10-digit mobile number.');
  end if;

  for v_row in
    select * from public.saas_tenants
    where status = 'active' and (p_tenant_id is null or p_tenant_id = '' or tenant_id = p_tenant_id)
  loop
    for v_mem in select * from jsonb_array_elements(coalesce(v_row.workspace_json->'members', '[]'::jsonb)) loop
      if right(regexp_replace(coalesce(v_mem->>'phone', ''), '\D', '', 'g'), 10) = v_digits then
        return jsonb_build_object(
          'ok', true,
          'member', v_mem,
          'account', jsonb_build_object(
            'tenantId', v_row.tenant_id,
            'libraryName', v_row.library_name,
            'ownerName', v_row.owner_name,
            'city', v_row.city,
            'status', v_row.status,
            'expiryDate', v_row.expiry_date
          ),
          'workspace', v_row.workspace_json
        );
      end if;
    end loop;
  end loop;

  return jsonb_build_object('ok', false, 'error', 'No student record found with this mobile number.');
end;
$$;

-- Save tenant workspace (verified by owner password_hash or super admin key_hash)
create or replace function public.saas_save_workspace(
  p_tenant_id text,
  p_auth_hash text,
  p_workspace_json jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
  v_updated integer;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';

  update public.saas_tenants
  set workspace_json = p_workspace_json,
      library_name = coalesce(nullif(trim(p_workspace_json->>'libraryName'), ''), library_name),
      updated_at = timezone('utc', now())
  where tenant_id = p_tenant_id
    and (password_hash = p_auth_hash or v_admin_hash = p_auth_hash);

  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized or library removed.');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------- 4. Mobile-Friendly Super Admin RPCs ----------

create or replace function public.saas_admin_login(p_key_hash text, p_login_id text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_cfg public.saas_config%rowtype;
  v_tenants jsonb;
begin
  select * into v_cfg from public.saas_config where id = 'global';
  if v_cfg.admin_key_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Invalid Super Admin password / control key.');
  end if;
  if p_login_id is not null and trim(p_login_id) <> '' and lower(trim(p_login_id)) <> lower(trim(v_cfg.admin_login_id)) then
    return jsonb_build_object('ok', false, 'error', 'Invalid Admin login ID.');
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'tenantId', tenant_id,
        'loginId', login_id,
        'libraryName', library_name,
        'ownerName', owner_name,
        'city', city,
        'totalSeats', total_seats,
        'status', status,
        'expiryDate', expiry_date,
        'createdAt', created_at,
        'workspace', workspace_json
      )
      order by created_at desc
    ),
    '[]'::jsonb
  ) into v_tenants
  from public.saas_tenants;

  return jsonb_build_object('ok', true, 'adminLoginId', v_cfg.admin_login_id, 'tenants', v_tenants);
end;
$$;

create or replace function public.saas_admin_set_status(
  p_key_hash text,
  p_tenant_id text,
  p_status text,
  p_expiry_date text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';
  if v_admin_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  update public.saas_tenants
  set status = p_status,
      expiry_date = coalesce(p_expiry_date, expiry_date),
      updated_at = timezone('utc', now())
  where tenant_id = p_tenant_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Permanently remove ANY Library / Owner
create or replace function public.saas_admin_remove_tenant(p_key_hash text, p_tenant_id text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';
  if v_admin_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  delete from public.saas_tenants where tenant_id = p_tenant_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Permanently remove ANY Student / Member from ANY Library (and release their seat)
create or replace function public.saas_admin_remove_member(
  p_key_hash text,
  p_tenant_id text,
  p_member_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
  v_ws jsonb;
  v_members jsonb;
  v_seats jsonb;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';
  if v_admin_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  select workspace_json into v_ws from public.saas_tenants where tenant_id = p_tenant_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Library not found');
  end if;

  select coalesce(jsonb_agg(m), '[]'::jsonb)
  into v_members
  from jsonb_array_elements(coalesce(v_ws->'members', '[]'::jsonb)) as m
  where m->>'id' <> p_member_id;

  select coalesce(
    jsonb_agg(
      case
        when s->>'memberId' = p_member_id then s || '{"status":"available","memberId":null}'::jsonb
        else s
      end
    ),
    '[]'::jsonb
  )
  into v_seats
  from jsonb_array_elements(coalesce(v_ws->'seats', '[]'::jsonb)) as s;

  v_ws := jsonb_set(v_ws, '{members}', v_members);
  v_ws := jsonb_set(v_ws, '{seats}', v_seats);

  update public.saas_tenants
  set workspace_json = v_ws,
      updated_at = timezone('utc', now())
  where tenant_id = p_tenant_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Permanently remove ANY Staff Admin from ANY Library
create or replace function public.saas_admin_remove_staff(
  p_key_hash text,
  p_tenant_id text,
  p_user_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
  v_ws jsonb;
  v_users jsonb;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';
  if v_admin_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  select workspace_json into v_ws from public.saas_tenants where tenant_id = p_tenant_id;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Library not found');
  end if;

  select coalesce(jsonb_agg(u), '[]'::jsonb)
  into v_users
  from jsonb_array_elements(coalesce(v_ws->'users', '[]'::jsonb)) as u
  where not (u->>'id' = p_user_id and coalesce(u->>'role', '') <> 'owner');

  v_ws := jsonb_set(v_ws, '{users}', v_users);

  update public.saas_tenants
  set workspace_json = v_ws,
      updated_at = timezone('utc', now())
  where tenant_id = p_tenant_id;

  return jsonb_build_object('ok', true);
end;
$$;

-- Rotate Super Admin login ID & password/key from mobile
create or replace function public.saas_admin_rotate_key(
  p_key_hash text,
  p_new_login_id text,
  p_new_key_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_admin_hash text;
begin
  select admin_key_hash into v_admin_hash from public.saas_config where id = 'global';
  if v_admin_hash <> p_key_hash then
    return jsonb_build_object('ok', false, 'error', 'Unauthorized');
  end if;

  update public.saas_config
  set admin_login_id = coalesce(nullif(lower(trim(p_new_login_id)), ''), admin_login_id),
      admin_key_hash = coalesce(nullif(trim(p_new_key_hash), ''), admin_key_hash),
      updated_at = timezone('utc', now())
  where id = 'global';

  return jsonb_build_object('ok', true);
end;
$$;

-- Grant RPC execution to browser anon & authenticated roles
grant execute on function public.saas_list_active_libraries() to anon, authenticated;
grant execute on function public.saas_register_tenant(text, text, text, text, text, text, text, integer, text, jsonb) to anon, authenticated;
grant execute on function public.saas_get_login_meta(text) to anon, authenticated;
grant execute on function public.saas_login_owner(text, text) to anon, authenticated;
grant execute on function public.saas_login_staff(text, text) to anon, authenticated;
grant execute on function public.saas_login_student(text, text) to anon, authenticated;
grant execute on function public.saas_save_workspace(text, text, jsonb) to anon, authenticated;
grant execute on function public.saas_admin_login(text, text) to anon, authenticated;
grant execute on function public.saas_admin_set_status(text, text, text, text) to anon, authenticated;
grant execute on function public.saas_admin_remove_tenant(text, text) to anon, authenticated;
grant execute on function public.saas_admin_remove_member(text, text, text) to anon, authenticated;
grant execute on function public.saas_admin_remove_staff(text, text, text) to anon, authenticated;
grant execute on function public.saas_admin_rotate_key(text, text, text) to anon, authenticated;
