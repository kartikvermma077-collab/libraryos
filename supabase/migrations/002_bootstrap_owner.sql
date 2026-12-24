-- =============================================================================
-- LibraryOS — Secure Initial Owner Bootstrap Template
-- Run ONLY AFTER creating the owner user in Supabase Auth Dashboard
-- (Authentication -> Users -> Add User). NEVER store plaintext passwords in SQL.
-- =============================================================================

-- Replace placeholders with your actual values before running in SQL Editor:
--   <AUTH_USER_UUID>  -> UUID from auth.users
--   <OWNER_EMAIL>     -> Owner email address
--   <OWNER_NAME>      -> Owner display name

/*
do $$
declare
  v_lib_id uuid;
  v_branch_id uuid;
  v_owner_role_id uuid;
begin
  insert into public.libraries (name, slug, currency, timezone, accounting_method)
  values ('Your Library Name', 'your-library-slug', 'INR', 'Asia/Kolkata', 'cash')
  returning id into v_lib_id;

  insert into public.branches (library_id, name, code, city, boys_capacity, girls_capacity, opening_balance)
  values (v_lib_id, 'Main Branch', 'MAIN', 'Bengaluru', 30, 20, 0)
  returning id into v_branch_id;

  select id into v_owner_role_id from public.roles where key = 'owner';

  insert into public.user_profiles (id, library_id, branch_id, role_id, full_name, email)
  values ('<AUTH_USER_UUID>'::uuid, v_lib_id, null, v_owner_role_id, '<OWNER_NAME>', '<OWNER_EMAIL>');

  -- Default membership plans
  insert into public.membership_plans (library_id, name, duration_days, price, renewal_fee, late_fee_per_day, grace_period_days)
  values
    (v_lib_id, 'Monthly Standard', 30, 2200, 2100, 50, 5),
    (v_lib_id, 'Quarterly Value', 90, 6000, 5700, 50, 7),
    (v_lib_id, 'Half-Yearly Focus', 180, 11200, 10600, 75, 10),
    (v_lib_id, 'Yearly Scholar', 365, 20400, 19200, 75, 14);
end $$;
*/
