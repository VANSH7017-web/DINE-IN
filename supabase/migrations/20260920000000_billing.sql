-- ---------- TAXES ----------
create table if not exists taxes (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  name text not null, -- e.g. "GST", "CGST", "SGST"
  rate_percentage numeric(5,2) not null check (rate_percentage >= 0),
  is_default boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- INVOICE SEQUENCES ----------
create table if not exists invoice_sequences (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  financial_year text not null, -- e.g. "2026-2027"
  prefix text not null, -- e.g. "INV-"
  last_value bigint not null default 0,
  updated_at timestamptz not null default now(),
  unique (restaurant_id, financial_year, prefix)
);

-- ---------- BILLS ----------
create table if not exists bills (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  session_id uuid not null references dining_sessions(id) on delete cascade,
  invoice_number text unique,
  status text not null default 'draft' check (status in ('draft', 'finalized', 'cancelled', 'refunded', 'partially_refunded')),
  payment_status text not null default 'unpaid' check (payment_status in ('unpaid', 'partially_paid', 'paid')),
  subtotal numeric(10,2) not null default 0,
  discount_amount numeric(10,2) not null default 0,
  taxable_amount numeric(10,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  rounding_amount numeric(10,2) not null default 0,
  grand_total numeric(10,2) not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  finalized_at timestamptz,
  finalized_by uuid references auth.users(id) on delete set null,
  cancelled_at timestamptz,
  cancellation_reason text
);

-- ---------- BILL ITEMS ----------
create table if not exists bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references bills(id) on delete cascade,
  order_item_id uuid not null references order_items(id) on delete restrict,
  item_name text not null,
  variant_name text,
  quantity int not null check (quantity > 0),
  unit_price numeric(10,2) not null,
  discount_amount numeric(10,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  line_total numeric(10,2) not null
);

-- Mark order items as billed
alter table order_items add column if not exists is_billed boolean not null default false;
alter table order_items add column if not exists bill_id uuid references bills(id) on delete set null;

-- ---------- PAYMENTS ----------
create table if not exists payments (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  bill_id uuid not null references bills(id) on delete cascade,
  payment_method text not null check (payment_method in ('cash', 'upi', 'card', 'other')),
  amount numeric(10,2) not null check (amount > 0),
  status text not null default 'completed' check (status in ('completed', 'refunded')),
  reference text,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null
);

-- ---------- CASH SESSIONS (SHIFTS) ----------
create table if not exists cash_sessions (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  opened_by uuid references auth.users(id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_by uuid references auth.users(id) on delete set null,
  closed_at timestamptz,
  opening_cash numeric(10,2) not null default 0,
  expected_closing_cash numeric(10,2),
  actual_closing_cash numeric(10,2),
  variance numeric(10,2)
);

-- ---------- CASH MOVEMENTS ----------
create table if not exists cash_movements (
  id uuid primary key default gen_random_uuid(),
  cash_session_id uuid not null references cash_sessions(id) on delete cascade,
  amount numeric(10,2) not null,
  type text not null check (type in ('sale', 'refund', 'withdrawal', 'manual')),
  reference text,
  created_at timestamptz not null default now()
);

-- ---------- AUDIT LOGS ----------
create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  restaurant_id uuid not null references restaurants(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  reason text,
  timestamp timestamptz not null default now()
);

-- ---------- INDEXES ----------
create index if not exists idx_bills_restaurant_status on bills(restaurant_id, status);
create index if not exists idx_bills_session on bills(session_id);
create index if not exists idx_payments_bill on payments(bill_id);
create index if not exists idx_audit_logs_restaurant on audit_logs(restaurant_id);
create index if not exists idx_taxes_restaurant on taxes(restaurant_id);

-- ============================================================================
-- RLS POLICIES FOR NEW TABLES
-- ============================================================================

alter table taxes enable row level security;
alter table invoice_sequences enable row level security;
alter table bills enable row level security;
alter table bill_items enable row level security;
alter table payments enable row level security;
alter table cash_sessions enable row level security;
alter table cash_movements enable row level security;
alter table audit_logs enable row level security;

create policy "staff manage taxes" on taxes
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

create policy "staff manage invoice_sequences" on invoice_sequences
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

create policy "staff manage bills" on bills
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

create policy "staff manage bill_items" on bill_items
  for all using (
    exists (
      select 1 from bills b
      where b.id = bill_items.bill_id and is_staff_of(b.restaurant_id)
    )
  ) with check (
    exists (
      select 1 from bills b
      where b.id = bill_items.bill_id and is_staff_of(b.restaurant_id)
    )
  );

create policy "staff manage payments" on payments
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

create policy "staff manage cash_sessions" on cash_sessions
  for all using (is_staff_of(restaurant_id)) with check (is_staff_of(restaurant_id));

create policy "staff manage cash_movements" on cash_movements
  for all using (
    exists (
      select 1 from cash_sessions cs
      where cs.id = cash_movements.cash_session_id and is_staff_of(cs.restaurant_id)
    )
  ) with check (
    exists (
      select 1 from cash_sessions cs
      where cs.id = cash_movements.cash_session_id and is_staff_of(cs.restaurant_id)
    )
  );

create policy "staff read audit_logs" on audit_logs
  for select using (is_staff_of(restaurant_id));

create policy "staff insert audit_logs" on audit_logs
  for insert with check (is_staff_of(restaurant_id));

-- GRANT permissions
grant select on public.taxes, public.invoice_sequences, public.bills, public.bill_items, public.payments, public.cash_sessions, public.cash_movements, public.audit_logs to anon, authenticated;
grant insert, update, delete on public.taxes, public.invoice_sequences, public.bills, public.bill_items, public.payments, public.cash_sessions, public.cash_movements, public.audit_logs to authenticated;

-- ============================================================================
-- RPC: GENERATE BILL
-- ============================================================================
create or replace function generate_bill(p_session_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_restaurant_id uuid;
  v_subtotal numeric(10,2) := 0;
  v_discount_amount numeric(10,2) := 0;
  v_taxable_amount numeric(10,2) := 0;
  v_tax_amount numeric(10,2) := 0;
  v_rounding numeric(10,2) := 0;
  v_grand_total numeric(10,2) := 0;
  v_bill_id uuid;
  v_invoice_number text;
  v_sequence record;
  v_fy text;
  v_tax record;
  v_session record;
begin
  -- 1. Validate session
  select * into v_session from dining_sessions where id = p_session_id;
  if not found then
    raise exception 'Session not found';
  end if;
  if v_session.status = 'closed' then
    raise exception 'Session is already closed';
  end if;
  v_restaurant_id := v_session.restaurant_id;

  -- 2. Verify ownership (Staff)
  if not is_staff_of(v_restaurant_id) then
    raise exception 'Unauthorized';
  end if;

  -- 3. Check if all valid orders are already billed
  -- Find unbilled order items for non-cancelled orders
  select coalesce(sum(line_total), 0) into v_subtotal
  from order_items oi
  join orders o on o.id = oi.order_id
  where o.session_id = p_session_id
    and o.status != 'cancelled'
    and oi.is_billed = false;

  if v_subtotal = 0 then
    raise exception 'No eligible items to bill';
  end if;

  -- 4. Discounts (simplistic for V1, pulling from session's coupon if any)
  v_discount_amount := coalesce(v_session.discount_amount, 0);
  if v_discount_amount > v_subtotal then
    v_discount_amount := v_subtotal;
  end if;

  v_taxable_amount := v_subtotal - v_discount_amount;

  -- 5. Calculate taxes
  for v_tax in (select rate_percentage from taxes where restaurant_id = v_restaurant_id and is_default = true and is_active = true) loop
    v_tax_amount := v_tax_amount + (v_taxable_amount * (v_tax.rate_percentage / 100));
  end loop;

  v_tax_amount := round(v_tax_amount, 2);
  v_grand_total := round(v_taxable_amount + v_tax_amount);
  v_rounding := v_grand_total - (v_taxable_amount + v_tax_amount);

  -- 6. Generate Invoice Number
  if extract(month from current_date) >= 4 then
    v_fy := extract(year from current_date)::text || '-' || (extract(year from current_date) + 1)::text;
  else
    v_fy := (extract(year from current_date) - 1)::text || '-' || extract(year from current_date)::text;
  end if;

  insert into invoice_sequences (restaurant_id, financial_year, prefix, last_value)
  values (v_restaurant_id, v_fy, 'INV-', 1)
  on conflict (restaurant_id, financial_year, prefix)
  do update set last_value = invoice_sequences.last_value + 1, updated_at = now()
  returning * into v_sequence;

  v_invoice_number := v_sequence.prefix || v_fy || '-' || lpad(v_sequence.last_value::text, 5, '0');

  -- 7. Create Bill
  insert into bills (
    restaurant_id, session_id, invoice_number, status, payment_status,
    subtotal, discount_amount, taxable_amount, tax_amount, rounding_amount, grand_total,
    created_by, finalized_at, finalized_by
  ) values (
    v_restaurant_id, p_session_id, v_invoice_number, 'finalized', 'unpaid',
    v_subtotal, v_discount_amount, v_taxable_amount, v_tax_amount, v_rounding, v_grand_total,
    p_user_id, now(), p_user_id
  ) returning id into v_bill_id;

  -- 8. Create Bill Items and Mark Billed
  insert into bill_items (
    bill_id, order_item_id, item_name, variant_name, quantity, unit_price,
    discount_amount, tax_rate, tax_amount, line_total
  )
  select
    v_bill_id, oi.id, oi.item_name, oi.variant_name, oi.quantity, oi.unit_price,
    0, 0, 0, oi.line_total
  from order_items oi
  join orders o on o.id = oi.order_id
  where o.session_id = p_session_id
    and o.status != 'cancelled'
    and oi.is_billed = false;

  update order_items oi
  set is_billed = true, bill_id = v_bill_id
  from orders o
  where o.id = oi.order_id
    and o.session_id = p_session_id
    and o.status != 'cancelled'
    and oi.is_billed = false;

  -- 9. Update Session Status
  update dining_sessions set status = 'bill_requested' where id = p_session_id;

  -- 10. Audit Log
  insert into audit_logs (restaurant_id, user_id, action, entity_type, entity_id, timestamp)
  values (v_restaurant_id, p_user_id, 'bill_generated', 'bills', v_bill_id, now());

  return jsonb_build_object('success', true, 'bill_id', v_bill_id, 'invoice_number', v_invoice_number);
end;
$$;
