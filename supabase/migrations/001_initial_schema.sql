-- =============================================================================
-- LibraryOS — Initial Multi-Library SaaS PostgreSQL Schema & RLS Policies
-- Target: Supabase PostgreSQL 15+
-- Tables (17): libraries, branches, roles, permissions, user_profiles,
--              members, membership_plans, membership_subscriptions,
--              seats, seat_bookings, income_transactions, expense_transactions,
--              payment_records, refunds, monthly_reports, notifications, audit_logs
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------- Shared updated_at Trigger ----------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- ---------- 1. Libraries (Tenant Root) ----------
create table if not exists public.libraries (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  currency text not null default 'INR' check (currency in ('INR')),
  timezone text not null default 'Asia/Kolkata',
  accounting_method text not null default 'cash' check (accounting_method in ('cash', 'accrual')),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- ---------- 2. Branches ----------
create table if not exists public.branches (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  name text not null,
  code text not null,
  city text,
  address text,
  phone text,
  boys_capacity integer not null default 0 check (boys_capacity >= 0),
  girls_capacity integer not null default 0 check (girls_capacity >= 0),
  opening_balance numeric(14,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, code)
);
create index if not exists idx_branches_library on public.branches(library_id);

-- ---------- 3. Roles ----------
create table if not exists public.roles (
  id uuid primary key default gen_random_uuid(),
  key text not null unique check (key in ('owner', 'admin')),
  label text not null,
  description text,
  created_at timestamptz not null default timezone('utc', now())
);

insert into public.roles (key, label, description)
values
  ('owner', 'Owner', 'Complete library, financial, branch, admin, and audit access'),
  ('admin', 'Admin', 'Operational access governed by owner-assigned permissions')
on conflict (key) do nothing;

-- ---------- 4. Permissions (Per-User Granular Controls) ----------
create table if not exists public.permissions (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  label text not null,
  category text not null
);

insert into public.permissions (key, label, category)
values
  ('view_financials', 'View Financials & P&L', 'finance'),
  ('edit_transactions', 'Edit Income/Expense Transactions', 'finance'),
  ('reverse_transactions', 'Reverse or Refund Transactions', 'finance'),
  ('manage_seats', 'Allocate, Move, Release & Block Seats', 'operations'),
  ('manage_members', 'Create, Edit & Renew Members', 'operations'),
  ('export_reports', 'Export PDF/Excel/CSV Reports', 'reports'),
  ('manage_settings', 'Manage Library & Branch Settings', 'system')
on conflict (key) do nothing;

-- ---------- 5. User Profiles (Linked to auth.users) ----------
create table if not exists public.user_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null, -- NULL = all branches
  role_id uuid not null references public.roles(id),
  full_name text not null,
  email text not null,
  permission_overrides jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, email)
);
create index if not exists idx_user_profiles_library on public.user_profiles(library_id);

-- ---------- 6. Membership Plans ----------
create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  name text not null,
  duration_days integer not null check (duration_days > 0),
  price numeric(12,2) not null check (price >= 0),
  renewal_fee numeric(12,2) not null check (renewal_fee >= 0),
  late_fee_per_day numeric(10,2) not null default 0 check (late_fee_per_day >= 0),
  grace_period_days integer not null default 5 check (grace_period_days >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, name)
);
create index if not exists idx_plans_library on public.membership_plans(library_id);

-- ---------- 7. Members ----------
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  member_code text not null,
  full_name text not null,
  phone text not null,
  email text,
  gender text not null check (gender in ('Boys', 'Girls')),
  joining_date date not null default current_date,
  monthly_fee numeric(12,2) not null default 0 check (monthly_fee >= 0),
  allow_multiple_seats boolean not null default false,
  payment_status text not null default 'Pending' check (payment_status in ('Paid', 'Pending', 'Overdue')),
  account_status text not null default 'Active' check (account_status in ('Active', 'Inactive')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, member_code)
);
create index if not exists idx_members_lib_branch on public.members(library_id, branch_id);
create index if not exists idx_members_search on public.members(library_id, full_name, phone);

-- ---------- 8. Membership Subscriptions ----------
create table if not exists public.membership_subscriptions (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  start_date date not null,
  expiry_date date not null check (expiry_date >= start_date),
  amount_invoiced numeric(12,2) not null check (amount_invoiced >= 0),
  amount_paid numeric(12,2) not null default 0 check (amount_paid >= 0),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled', 'renewed')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_subs_member on public.membership_subscriptions(member_id, expiry_date desc);

-- ---------- 9. Seats ----------
create table if not exists public.seats (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  seat_number text not null,
  section text not null check (section in ('Boys', 'Girls')),
  floor_label text not null default 'Floor 1',
  row_number integer not null default 1,
  status text not null default 'available' check (status in ('available', 'occupied', 'reserved', 'maintenance')),
  reserved_note text,
  maintenance_note text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (branch_id, seat_number)
);
create index if not exists idx_seats_lib_branch on public.seats(library_id, branch_id, section, status);

-- ---------- 10. Seat Bookings (History Preserved Forever) ----------
create table if not exists public.seat_bookings (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  seat_id uuid not null references public.seats(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  allocated_by uuid references public.user_profiles(id) on delete set null,
  start_date date not null default current_date,
  end_date date,
  status text not null default 'active' check (status in ('active', 'released', 'transferred', 'cancelled')),
  notes text,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Enforce: one seat cannot have multiple active bookings
create unique index if not exists uq_active_seat_booking
  on public.seat_bookings(seat_id)
  where status = 'active';

-- Enforce: one member cannot occupy multiple active seats
create unique index if not exists uq_active_member_seat
  on public.seat_bookings(member_id)
  where status = 'active';

-- Enforce: Boys' and Girls' section rule at database level
create or replace function public.validate_seat_booking_rules()
returns trigger
language plpgsql
as $$
declare
  v_seat_section text;
  v_seat_status text;
  v_seat_branch uuid;
  v_member_gender text;
  v_member_branch uuid;
begin
  if new.status = 'active' then
    select section, status, branch_id into v_seat_section, v_seat_status, v_seat_branch
      from public.seats where id = new.seat_id;
    select gender, branch_id into v_member_gender, v_member_branch
      from public.members where id = new.member_id;

    if v_seat_branch <> v_member_branch or v_seat_branch <> new.branch_id then
      raise exception 'Cross-branch seat allocation is prohibited.';
    end if;
    if v_seat_section <> v_member_gender then
      raise exception 'Section rule violation: % member cannot occupy % section seat.', v_member_gender, v_seat_section;
    end if;
    if v_seat_status = 'maintenance' then
      raise exception 'Cannot allocate a seat under maintenance.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_validate_seat_booking on public.seat_bookings;
create trigger trg_validate_seat_booking
  before insert or update on public.seat_bookings
  for each row execute function public.validate_seat_booking_rules();

-- ---------- 11. Income Transactions ----------
create table if not exists public.income_transactions (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  transaction_code text not null,
  member_id uuid references public.members(id) on delete set null,
  subscription_id uuid references public.membership_subscriptions(id) on delete set null,
  category text not null check (category in (
    'Membership fees', 'Admission fees', 'Seat booking fees',
    'Renewal fees', 'Late fees', 'Other income'
  )),
  amount numeric(14,2) not null check (amount > 0),
  transaction_date date not null default current_date,
  payment_method text not null check (payment_method in ('Cash', 'UPI', 'Bank transfer', 'Other')),
  payment_reference text,
  description text not null,
  receipt_url text,
  status text not null default 'completed' check (status in ('completed', 'refunded', 'reversed', 'cancelled')),
  recorded_by uuid references public.user_profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, transaction_code)
);
create index if not exists idx_income_lib_date on public.income_transactions(library_id, branch_id, transaction_date desc);

-- ---------- 12. Expense Transactions ----------
create table if not exists public.expense_transactions (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  expense_code text not null,
  category text not null check (category in (
    'Library rent', 'Electricity', 'Water', 'Internet', 'Staff salaries',
    'Cleaning', 'Security', 'Maintenance', 'Furniture', 'Stationery',
    'Equipment', 'Miscellaneous'
  )),
  amount numeric(14,2) not null check (amount > 0),
  expense_date date not null default current_date,
  payment_method text not null check (payment_method in ('Cash', 'UPI', 'Bank transfer', 'Other')),
  vendor_name text,
  description text not null,
  receipt_url text,
  status text not null default 'completed' check (status in ('completed', 'reversed')),
  recorded_by uuid references public.user_profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (library_id, expense_code)
);
create index if not exists idx_expense_lib_date on public.expense_transactions(library_id, branch_id, expense_date desc);

-- ---------- 13. Payment Records (Prevents Double-Counting vs Subscriptions) ----------
create table if not exists public.payment_records (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  member_id uuid not null references public.members(id) on delete restrict,
  subscription_id uuid references public.membership_subscriptions(id) on delete set null,
  income_transaction_id uuid unique references public.income_transactions(id) on delete restrict,
  amount_received numeric(14,2) not null check (amount_received > 0),
  payment_date date not null default current_date,
  payment_method text not null check (payment_method in ('Cash', 'UPI', 'Bank transfer', 'Other')),
  reference text,
  created_at timestamptz not null default timezone('utc', now())
);

-- ---------- 14. Refunds (Auditable Reversals) ----------
create table if not exists public.refunds (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete restrict,
  income_transaction_id uuid not null references public.income_transactions(id) on delete restrict,
  amount numeric(14,2) not null check (amount > 0),
  reason text not null,
  refund_date date not null default current_date,
  processed_by uuid references public.user_profiles(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now())
);

-- ---------- 15. Monthly Reports (Immutable Historical Snapshots) ----------
create table if not exists public.monthly_reports (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  period_month text not null check (period_month ~ '^\d{4}-\d{2}$'),
  opening_balance numeric(14,2) not null default 0,
  total_revenue numeric(14,2) not null default 0,
  total_expenses numeric(14,2) not null default 0,
  net_profit numeric(14,2) not null default 0,
  outstanding_dues numeric(14,2) not null default 0,
  total_members integer not null default 0,
  boys_occupied integer not null default 0,
  girls_occupied integer not null default 0,
  available_seats integer not null default 0,
  snapshot_json jsonb not null default '{}'::jsonb,
  closed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  unique (branch_id, period_month)
);

-- ---------- 16. Notifications ----------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete cascade,
  severity text not null default 'info' check (severity in ('info', 'warning', 'success', 'critical')),
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default timezone('utc', now())
);

-- ---------- 17. Audit Logs (Append-Only) ----------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  library_id uuid not null references public.libraries(id) on delete cascade,
  branch_id uuid references public.branches(id) on delete set null,
  actor_id uuid references public.user_profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);
create index if not exists idx_audit_lib_created on public.audit_logs(library_id, created_at desc);

-- ---------- Attach updated_at triggers ----------
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'libraries', 'branches', 'user_profiles', 'membership_plans',
    'members', 'membership_subscriptions', 'seats', 'seat_bookings',
    'income_transactions', 'expense_transactions'
  ] loop
    execute format('drop trigger if exists trg_%I_updated_at on public.%I;', tbl, tbl);
    execute format('create trigger trg_%I_updated_at before update on public.%I for each row execute function public.set_updated_at();', tbl, tbl);
  end loop;
end $$;

-- =============================================================================
-- Security Helper Functions & Multi-Library Row Level Security (RLS)
-- =============================================================================
create or replace function public.current_user_library_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select library_id from public.user_profiles
  where id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select r.key
  from public.user_profiles up
  join public.roles r on r.id = up.role_id
  where up.id = auth.uid() and up.is_active = true
  limit 1;
$$;

create or replace function public.has_permission(p_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case
    when public.current_user_role() = 'owner' then true
    else coalesce(
      (select (permission_overrides ->> p_key)::boolean
       from public.user_profiles
       where id = auth.uid() and is_active = true),
      false
    )
  end;
$$;

-- Enable RLS on ALL tenant tables
alter table public.libraries enable row level security;
alter table public.branches enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.user_profiles enable row level security;
alter table public.members enable row level security;
alter table public.membership_plans enable row level security;
alter table public.membership_subscriptions enable row level security;
alter table public.seats enable row level security;
alter table public.seat_bookings enable row level security;
alter table public.income_transactions enable row level security;
alter table public.expense_transactions enable row level security;
alter table public.payment_records enable row level security;
alter table public.refunds enable row level security;
alter table public.monthly_reports enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_logs enable row level security;

-- Reference catalogs readable by authenticated users
create policy "roles_read_auth" on public.roles for select to authenticated using (true);
create policy "permissions_read_auth" on public.permissions for select to authenticated using (true);

-- Libraries: strict tenant isolation
create policy "libraries_tenant_select" on public.libraries
  for select to authenticated using (id = public.current_user_library_id());
create policy "libraries_owner_update" on public.libraries
  for update to authenticated using (id = public.current_user_library_id() and public.current_user_role() = 'owner');

-- User profiles: read own library; only owner modifies team profiles
create policy "profiles_tenant_select" on public.user_profiles
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "profiles_owner_manage" on public.user_profiles
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.current_user_role() = 'owner')
  with check (library_id = public.current_user_library_id() and public.current_user_role() = 'owner');

-- Branches
create policy "branches_tenant_select" on public.branches
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "branches_manage_settings" on public.branches
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.has_permission('manage_settings'))
  with check (library_id = public.current_user_library_id() and public.has_permission('manage_settings'));

-- Members & Plans & Subscriptions
create policy "members_tenant_select" on public.members
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "members_write_perm" on public.members
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.has_permission('manage_members'))
  with check (library_id = public.current_user_library_id() and public.has_permission('manage_members'));

create policy "plans_tenant_select" on public.membership_plans
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "plans_write_perm" on public.membership_plans
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.has_permission('manage_settings'))
  with check (library_id = public.current_user_library_id() and public.has_permission('manage_settings'));

create policy "subs_tenant_select" on public.membership_subscriptions
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "subs_write_perm" on public.membership_subscriptions
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.has_permission('manage_members'))
  with check (library_id = public.current_user_library_id() and public.has_permission('manage_members'));

-- Seats & Seat Bookings (never delete historical seat bookings)
create policy "seats_tenant_select" on public.seats
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "seats_write_perm" on public.seats
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.has_permission('manage_seats'))
  with check (library_id = public.current_user_library_id() and public.has_permission('manage_seats'));

create policy "bookings_tenant_select" on public.seat_bookings
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "bookings_insert_perm" on public.seat_bookings
  for insert to authenticated with check (library_id = public.current_user_library_id() and public.has_permission('manage_seats'));
create policy "bookings_update_perm" on public.seat_bookings
  for update to authenticated using (library_id = public.current_user_library_id() and public.has_permission('manage_seats'));

-- Income, Expenses, Payments, Refunds (no hard DELETE policies — use status='reversed'/'refunded')
create policy "income_select_perm" on public.income_transactions
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "income_insert_auth" on public.income_transactions
  for insert to authenticated with check (library_id = public.current_user_library_id());
create policy "income_update_perm" on public.income_transactions
  for update to authenticated using (
    library_id = public.current_user_library_id()
    and (public.has_permission('edit_transactions') or public.has_permission('reverse_transactions'))
  );

create policy "expense_select_perm" on public.expense_transactions
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "expense_insert_auth" on public.expense_transactions
  for insert to authenticated with check (library_id = public.current_user_library_id());
create policy "expense_update_perm" on public.expense_transactions
  for update to authenticated using (
    library_id = public.current_user_library_id()
    and (public.has_permission('edit_transactions') or public.has_permission('reverse_transactions'))
  );

create policy "payments_tenant_select" on public.payment_records
  for select to authenticated using (library_id = public.current_user_library_id());
create policy "payments_insert_auth" on public.payment_records
  for insert to authenticated with check (library_id = public.current_user_library_id());

create policy "refunds_tenant_select" on public.refunds
  for select to authenticated using (library_id = public.current_user_library_id() and public.has_permission('view_financials'));
create policy "refunds_insert_perm" on public.refunds
  for insert to authenticated with check (library_id = public.current_user_library_id() and public.has_permission('reverse_transactions'));

-- Monthly Reports & Notifications & Append-Only Audit Logs
create policy "monthly_reports_fin_select" on public.monthly_reports
  for select to authenticated using (library_id = public.current_user_library_id() and public.has_permission('view_financials'));
create policy "monthly_reports_owner_write" on public.monthly_reports
  for all to authenticated
  using (library_id = public.current_user_library_id() and public.current_user_role() = 'owner')
  with check (library_id = public.current_user_library_id() and public.current_user_role() = 'owner');

create policy "notifications_tenant_all" on public.notifications
  for all to authenticated
  using (library_id = public.current_user_library_id())
  with check (library_id = public.current_user_library_id());

create policy "audit_logs_owner_select" on public.audit_logs
  for select to authenticated using (library_id = public.current_user_library_id() and public.current_user_role() = 'owner');
create policy "audit_logs_append_only" on public.audit_logs
  for insert to authenticated with check (library_id = public.current_user_library_id());
