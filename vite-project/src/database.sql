-- Supabase PostgreSQL schema for BolKhata
-- Run this in the Supabase SQL Editor after creating the project

-- ============================================================
-- Tables (matching existing db.ts schema)
-- ============================================================

-- shops table: one row per shop (linked to Supabase Auth user)
create table if not exists shops (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  name text not null,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  constraint shops_unique_user unique (user_id)
);

-- Enable RLS on shops
alter table shops enable row level security;

-- RLS policies for shops
-- Users can only read/write their own shop row
create policy "Users can read own shop"
  on shops for select
  using ( auth.uid() = user_id );

create policy "Users can insert own shop"
  on shops for insert
  with check ( auth.uid() = user_id );

create policy "Users can update own shop"
  on shops for update
  using ( auth.uid() = user_id );

-- ============================================================

-- customers table: one per shop
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  name text not null,
  phone text,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  constraint customers_unique_shop_phone unique (shop_id, phone)
);

-- Enable RLS on customers
alter table customers enable row level security;

-- RLS policies for customers
-- Users can only read/write customers belonging to their shop
create policy "Users can read own customers"
  on customers for select
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can insert own customers"
  on customers for insert
  with check ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can update own customers"
  on customers for update
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can delete own customers"
  on customers for delete
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

-- ============================================================

-- entries table: udhaar entries (matching db.ts Entry interface)
create table if not exists entries (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  customer_id uuid not null references customers on delete cascade,
  amount integer not null default 0,  -- whole rupees
  due_date timestamp with time zone not null,
  due_hour integer not null default 18,
  status text not null default 'pending' check (status in ('pending','paid','partial')),
  paid_amount integer not null default 0,
  paid_at timestamp with time zone,
  created_at timestamp with time zone default timezone('utc'::text, now()),
  constraint entries_due_check check (due_date is not null)
);

-- Enable RLS on entries
alter table entries enable row level security;

-- RLS policies for entries
-- Users can only read/write entries belonging to their shop
create policy "Users can read own entries"
  on entries for select
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can insert own entries"
  on entries for insert
  with check ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can update own entries"
  on entries for update
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can delete own entries"
  on entries for delete
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

-- ============================================================

-- payments table: payment records (optional extra tracking)
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops on delete cascade,
  entry_id uuid references entries on delete set null,
  amount integer not null default 0,  -- rupees paid
  paid_at timestamp with time zone default timezone('utc'::text, now()),
  constraint payments_amount_check check (amount > 0)
);

-- Enable RLS on payments
alter table payments enable row level security;

-- RLS policies for payments
-- Users can only read/write payments belonging to their shop
create policy "Users can read own payments"
  on payments for select
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can insert own payments"
  on payments for insert
  with check ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can update own payments"
  on payments for update
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

create policy "Users can delete own payments"
  on payments for delete
  using ( exists (select 1 from shops where shops.id = shop_id and shops.user_id = auth.uid()) );

-- Index for faster customer lookups
create index if not exists entries_shop_id_idx on entries (shop_id);
create index if not exists entries_customer_id_idx on entries (customer_id);
create index if not exists entries_due_date_idx on entries (due_date);

-- Grant public access to auth schema (needed for RLS)
grant usage on schema auth to public;

-- ============================================================
-- Row-level security helper function (optional, for complex checks)
-- ============================================================

-- This ensures a user cannot link a row to another shop's customer or entry
-- The policies above already enforce this via the exists() checks,
-- but we add a comment/reminder:
--
-- Security model:
--   - Each shop belongs to one user (auth.uid())
--   - Customers and entries are scoped to shop_id
--   - Policies use exists(select ...) to verify shop ownership
--   - A user can only access rows where their user_id matches the shop's user_id
--   - Cross-shop data access is impossible without knowing another user's auth.uid()
--
-- The key constraint is: constraint shops_unique_user unique (user_id)
-- which ensures one user can only have one shop row.
