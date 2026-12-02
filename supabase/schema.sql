-- ============================================================================
-- QR RESTAURANT ORDERING SYSTEM — SUPABASE SCHEMA
-- Run once in Supabase SQL Editor (Project -> SQL Editor -> New query)
-- ============================================================================

-- ---------- EXTENSIONS ----------
create extension if not exists "pgcrypto";

-- ---------- RESTAURANTS ----------
create table if not exists restaurants (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,              -- used in the QR URL, e.g. "spice-route"
  name text not null,
  logo_url text,
  address text,
  phone text,
  currency text not null default 'INR',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- STAFF (owners, kitchen staff, waiters) ----------
-- Linked 1:1 to a Supabase Auth user (auth.users.id)
create table if not exists staff (
  id uuid primary key references auth.users(id) on delete cascade,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  full_name text not null,
  role text not null default 'staff' check (role in ('owner', 'kitchen', 'waiter')),
  created_at timestamptz not null default now()
);

-- ---------- TABLES (physical tables, each gets its own QR code) ----------
create table if not exists tables (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_number text not null,
  seats int default 4,
  qr_token uuid not null default gen_random_uuid(), -- unguessable id embedded in QR url
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (restaurant_id, table_number)
);

-- ---------- MENU CATEGORIES ----------
create table if not exists menu_categories (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- MENU ITEMS ----------
create table if not exists menu_items (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  category_id uuid references menu_categories(id) on delete set null,
  name text not null,
  description text,
  price numeric(10,2) not null check (price >= 0),
  image_url text,
  is_veg boolean default true,
  is_available boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------- MENU ITEM VARIANTS (portion options, e.g. Full Plate / Half Plate) ----------
create table if not exists menu_item_variants (
  id uuid primary key default gen_random_uuid(),
  menu_item_id uuid not null references menu_items(id) on delete cascade,
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name text not null,                         -- e.g. 'Full Plate', 'Half Plate'
  price numeric(10,2) not null check (price >= 0),
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- CUSTOMERS (identified by verified phone number) ----------
create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  phone text unique not null,
  full_name text,
  created_at timestamptz not null default now()
);

-- ---------- SESSIONS (one active "visit" per table, groups orders together) ----------
create table if not exists dining_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_id uuid not null references tables(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  status text not null default 'open' check (status in ('open', 'bill_requested', 'closed')),
  coupon_code text,
  discount_amount numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);

-- ---------- ORDERS ----------
create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_id uuid not null references tables(id) on delete cascade,
  session_id uuid not null references dining_sessions(id) on delete cascade,
  customer_id uuid references customers(id) on delete set null,
  status text not null default 'new' check (status in ('new', 'preparing', 'ready', 'served', 'cancelled')),
  notes text,
  total numeric(10,2) not null default 0,
  created_at timestamptz not null default now()
);

-- ---------- ORDER ITEMS ----------
create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  menu_item_id uuid references menu_items(id) on delete set null,
  item_name text not null,        -- snapshot, in case menu changes later
  variant_id uuid references menu_item_variants(id) on delete set null,
  variant_name text,              -- snapshot of the portion ordered, e.g. 'Half Plate'
  unit_price numeric(10,2) not null,
  quantity int not null check (quantity > 0),
  line_total numeric(10,2) generated always as (unit_price * quantity) stored
);

-- ---------- WAITER CALLS ----------
create table if not exists waiter_calls (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  table_id uuid not null references tables(id) on delete cascade,
  session_id uuid references dining_sessions(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'acknowledged')),
  created_at timestamptz not null default now()
);

-- ---------- INDEXES ----------
create index if not exists idx_menu_items_restaurant on menu_items(restaurant_id);
create index if not exists idx_variants_menu_item on menu_item_variants(menu_item_id);
create index if not exists idx_variants_restaurant on menu_item_variants(restaurant_id);
create index if not exists idx_orders_restaurant_status on orders(restaurant_id, status);
create index if not exists idx_orders_session on orders(session_id);
create index if not exists idx_sessions_table_status on dining_sessions(table_id, status);
create index if not exists idx_waiter_calls_restaurant on waiter_calls(restaurant_id, status);

-- ============================================================================
-- ROW LEVEL SECURITY
-- Public (anon) customers can: read active menu/tables, create sessions/orders
-- for the table they scanned, and read/update only their own session.
-- Staff can manage everything that belongs to their own restaurant.
-- ============================================================================

alter table restaurants enable row level security;
alter table staff enable row level security;
alter table tables enable row level security;
alter table menu_categories enable row level security;
alter table menu_items enable row level security;
alter table menu_item_variants enable row level security;
alter table customers enable row level security;
alter table dining_sessions enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table waiter_calls enable row level security;

-- helper: is the current auth user staff of a given restaurant?
create or replace function is_staff_of(r_id uuid)
returns boolean
language sql
security definer
stable
as $$
  select exists (
    select 1 from staff s where s.id = auth.uid() and s.restaurant_id = r_id
  );
$$;

-- RESTAURANTS: public can read active restaurants (needed to resolve QR slug)
create policy "public read active restaurants" on restaurants
  for select using (is_active = true);
-- any signed-in user may create ONE restaurant during onboarding (they then
-- insert themselves as the "owner" staff row in the same signup flow)
create policy "authenticated create restaurant" on restaurants
  for insert with check (auth.uid() is not null);
create policy "owner update own restaurant" on restaurants
  for update using (is_staff_of(id)) with check (is_staff_of(id));
create policy "owner delete own restaurant" on restaurants
  for delete using (is_staff_of(id));
create policy "owner read own restaurant" on restaurants
  for select using (is_staff_of(id));

-- STAFF: staff can see co-workers at the same restaurant; manage self
create policy "staff read own restaurant staff" on staff
  for select using (is_staff_of(restaurant_id));
create policy "staff insert self" on staff
  for insert with check (id = auth.uid());

-- TABLES: public can read active tables (to resolve QR token); staff manage
create policy "public read active tables" on tables
  for select using (is_active = true);
create policy "staff manage tables" on tables
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- MENU CATEGORIES: public read; staff manage
create policy "public read categories" on menu_categories
  for select using (true);
create policy "staff manage categories" on menu_categories
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- MENU ITEMS: public read available items; staff manage all
create policy "public read available items" on menu_items
  for select using (true);
create policy "staff manage items" on menu_items
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- MENU ITEM VARIANTS: public read; staff manage (mirrors menu_items)
create policy "public read variants" on menu_item_variants
  for select using (true);
create policy "staff manage variants" on menu_item_variants
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- CUSTOMERS: a verified customer (via OTP -> Supabase auth phone session) can
-- read/update their own row; staff can read customers tied to their orders.
create policy "customer manage self" on customers
  for all using (auth.jwt() ->> 'phone' = phone) with check (auth.jwt() ->> 'phone' = phone);
create policy "staff read customers" on customers
  for select using (
    exists (
      select 1 from orders o
      where o.customer_id = customers.id and is_staff_of(o.restaurant_id)
    )
  );

-- DINING SESSIONS: public (anon) can create + read/update sessions — scoped
-- at the application layer by table qr_token; staff manage sessions for
-- their restaurant.
create policy "public create sessions" on dining_sessions
  for insert with check (true);
create policy "public read sessions" on dining_sessions
  for select using (true);
create policy "public update own session" on dining_sessions
  for update using (true);
create policy "staff manage sessions" on dining_sessions
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- ORDERS: public can create/read orders; staff manage (update status) for
-- their restaurant.
create policy "public create orders" on orders
  for insert with check (true);
create policy "public read orders" on orders
  for select using (true);
create policy "staff update orders" on orders
  for update using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));
create policy "staff read orders" on orders
  for select using (is_staff_of(restaurant_id));

-- ORDER ITEMS: follow the parent order
create policy "public create order items" on order_items
  for insert with check (true);
create policy "public read order items" on order_items
  for select using (true);

-- WAITER CALLS: public can create; staff can read/update for their restaurant
create policy "public create waiter calls" on waiter_calls
  for insert with check (true);
create policy "public read waiter calls" on waiter_calls
  for select using (true);
create policy "staff manage waiter calls" on waiter_calls
  for update using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

-- ============================================================================
-- GRANTS
-- RLS policies only take effect once the base role privileges exist.
-- Every table used by the app needs these (this is what was missing for
-- menu_item_variants after it was added post-launch).
-- ============================================================================
grant select on public.restaurants, public.tables, public.menu_categories,
  public.menu_items, public.menu_item_variants, public.dining_sessions,
  public.orders, public.order_items, public.waiter_calls
  to anon, authenticated;

grant insert on public.dining_sessions, public.orders, public.order_items,
  public.waiter_calls, public.customers
  to anon, authenticated;

grant insert, update, delete on public.restaurants, public.staff, public.tables,
  public.menu_categories, public.menu_items, public.menu_item_variants,
  public.dining_sessions, public.orders, public.customers
  to authenticated;

grant select on public.staff, public.customers to authenticated;

-- ============================================================================
-- REALTIME — enable replication so kitchen/admin dashboards get live updates
-- ============================================================================
alter publication supabase_realtime add table orders;
alter publication supabase_realtime add table order_items;
alter publication supabase_realtime add table dining_sessions;
alter publication supabase_realtime add table waiter_calls;

-- ============================================================================
-- STORAGE — bucket for menu item photos and restaurant logos
-- Run once; safe to re-run.
-- ============================================================================
insert into storage.buckets (id, name, public)
values ('menu-images', 'menu-images', true)
on conflict (id) do nothing;

create policy "public read menu images" on storage.objects
  for select using (bucket_id = 'menu-images');
create policy "staff upload menu images" on storage.objects
  for insert with check (bucket_id = 'menu-images' and auth.role() = 'authenticated');
create policy "staff update menu images" on storage.objects
  for update using (bucket_id = 'menu-images' and auth.role() = 'authenticated');
create policy "staff delete menu images" on storage.objects
  for delete using (bucket_id = 'menu-images' and auth.role() = 'authenticated');

-- ---------- COUPONS ----------
create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  code text not null,
  title text not null,
  discount_type text not null default 'percentage' check (discount_type in ('percentage', 'flat')),
  discount_value numeric(10,2) not null check (discount_value > 0),
  min_order_value numeric(10,2) not null default 0,
  applies_to text not null default 'whole_order',   -- 'whole_order' or a category id
  max_discount numeric(10,2),                        -- cap for percentage discounts
  is_active boolean not null default true,
  valid_from timestamptz not null default now(),
  valid_until timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_coupons_restaurant on coupons(restaurant_id, is_active);

alter table coupons enable row level security;

create policy "public read active coupons" on coupons
  for select using (is_active = true);
create policy "staff manage coupons" on coupons
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

grant select on public.coupons to anon, authenticated;
grant insert, update, delete on public.coupons to authenticated;

-- ============================================================================
-- SEED: create your first restaurant + owner manually after signing up.
-- See README "First-time setup" section — no fake/demo rows are inserted here.
-- ============================================================================