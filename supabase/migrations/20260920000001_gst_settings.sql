-- ============================================================================
-- MIGRATION 2: GST Settings & Updated Billing Architecture
-- Run in Supabase SQL Editor AFTER migration 20260920000000_billing.sql
-- ============================================================================

-- ── 1. restaurants: add legal & GST config fields ─────────────────────────
alter table restaurants
  add column if not exists email text,
  add column if not exists gst_registered boolean not null default false,
  add column if not exists gstin text,
  add column if not exists fssai_no text,
  add column if not exists pan_no text,
  add column if not exists state_code text,
  add column if not exists invoice_prefix text not null default 'INV/',
  add column if not exists invoice_footer text;

-- ── 2. taxes: add tax_type for CGST / SGST / IGST distinction ────────────
alter table taxes
  add column if not exists tax_type text check (tax_type in ('CGST', 'SGST', 'IGST'));

-- ── 3. menu_items: add HSN/SAC code ──────────────────────────────────────
alter table menu_items
  add column if not exists hsn_sac_code text;

-- ── 4. bills: add restaurant snapshot + GST tax columns ──────────────────
alter table bills
  add column if not exists business_name text,
  add column if not exists business_address text,
  add column if not exists business_phone text,
  add column if not exists business_email text,
  add column if not exists gstin text,
  add column if not exists fssai_no text,
  add column if not exists pan_no text,
  add column if not exists supplier_state_code text,
  add column if not exists place_of_supply_state_code text,
  add column if not exists supply_type text check (supply_type in ('intra_state', 'inter_state')),
  add column if not exists reverse_charge boolean not null default false,
  add column if not exists cgst_rate numeric(5,2) not null default 0,
  add column if not exists cgst_amount numeric(10,2) not null default 0,
  add column if not exists sgst_rate numeric(5,2) not null default 0,
  add column if not exists sgst_amount numeric(10,2) not null default 0,
  add column if not exists igst_rate numeric(5,2) not null default 0,
  add column if not exists igst_amount numeric(10,2) not null default 0;

-- ── 5. bill_items: full per-item tax fields ────────────────────────────────
alter table bill_items
  add column if not exists hsn_sac_code text,
  add column if not exists gross_amount numeric(10,2) not null default 0,
  add column if not exists taxable_amount numeric(10,2) not null default 0,
  add column if not exists cgst_rate numeric(5,2) not null default 0,
  add column if not exists cgst_amount numeric(10,2) not null default 0,
  add column if not exists sgst_rate numeric(5,2) not null default 0,
  add column if not exists sgst_amount numeric(10,2) not null default 0,
  add column if not exists igst_rate numeric(5,2) not null default 0,
  add column if not exists igst_amount numeric(10,2) not null default 0,
  add column if not exists tax_amount_item numeric(10,2) not null default 0;

-- Unique constraint: one order_item → at most one bill_item (defense in depth)
alter table bill_items
  drop constraint if exists bill_items_order_item_id_unique;
alter table bill_items
  add constraint bill_items_order_item_id_unique unique (order_item_id);

-- ── 6. Updated generate_bill RPC ──────────────────────────────────────────
create or replace function generate_bill(p_session_id uuid, p_user_id uuid)
returns jsonb
language plpgsql
security definer
as $$
declare
  v_session        record;
  v_restaurant     record;
  v_cgst_rate      numeric(5,2) := 0;
  v_sgst_rate      numeric(5,2) := 0;
  v_igst_rate      numeric(5,2) := 0;
  v_supply_type    text := 'intra_state';
  v_subtotal       numeric(10,2) := 0;
  v_discount       numeric(10,2) := 0;
  v_taxable_total  numeric(10,2) := 0;
  v_cgst_total     numeric(10,2) := 0;
  v_sgst_total     numeric(10,2) := 0;
  v_igst_total     numeric(10,2) := 0;
  v_tax_total      numeric(10,2) := 0;
  v_grand_total    numeric(10,2) := 0;
  v_rounding       numeric(10,2) := 0;
  v_bill_id        uuid;
  v_invoice_number text;
  v_seq            record;
  v_fy             text;
  v_item           record;
  v_item_gross     numeric(10,2);
  v_item_disc      numeric(10,2);
  v_item_taxable   numeric(10,2);
  v_item_cgst      numeric(10,2);
  v_item_sgst      numeric(10,2);
  v_item_igst      numeric(10,2);
  v_item_tax       numeric(10,2);
  v_item_total     numeric(10,2);
  v_existing_bill  jsonb;
begin

  -- ── 1. LOCK dining_session to prevent concurrent billing ─────────────────
  select * into v_session
  from dining_sessions
  where id = p_session_id
  for update;

  if not found then
    raise exception 'Session not found';
  end if;

  if v_session.status = 'closed' then
    raise exception 'Session is already closed';
  end if;

  -- ── 2. Authorization ─────────────────────────────────────────────────────
  if not is_staff_of(v_session.restaurant_id) then
    raise exception 'Unauthorized';
  end if;

  -- ── 3. Idempotency: return existing finalized bill if it exists ───────────
  select jsonb_build_object(
    'success', true,
    'bill_id', id,
    'invoice_number', invoice_number,
    'already_exists', true
  ) into v_existing_bill
  from bills
  where session_id = p_session_id
    and status = 'finalized'
  limit 1;

  if v_existing_bill is not null then
    return v_existing_bill;
  end if;

  -- ── 4. Read restaurant settings ──────────────────────────────────────────
  select * into v_restaurant
  from restaurants
  where id = v_session.restaurant_id;

  -- ── 5. Read default tax rates (only if gst_registered) ───────────────────
  if v_restaurant.gst_registered then
    select rate_percentage into v_cgst_rate
    from taxes
    where restaurant_id = v_restaurant.id
      and tax_type = 'CGST'
      and is_active = true
    order by is_default desc, id
    limit 1;
    v_cgst_rate := coalesce(v_cgst_rate, 0);

    select rate_percentage into v_sgst_rate
    from taxes
    where restaurant_id = v_restaurant.id
      and tax_type = 'SGST'
      and is_active = true
    order by is_default desc, id
    limit 1;
    v_sgst_rate := coalesce(v_sgst_rate, 0);

    select rate_percentage into v_igst_rate
    from taxes
    where restaurant_id = v_restaurant.id
      and tax_type = 'IGST'
      and is_active = true
    order by is_default desc, id
    limit 1;
    v_igst_rate := coalesce(v_igst_rate, 0);

    -- V1: for dine-in, place of supply = restaurant's own state → intra_state
    -- Schema stores both state codes for historical accuracy
    v_supply_type := 'intra_state';
  end if;

  -- ── 6. Verify eligible items exist (defense in depth: both filters) ───────
  select coalesce(sum(oi.line_total), 0) into v_subtotal
  from order_items oi
  join orders o on o.id = oi.order_id
  where o.session_id = p_session_id
    and o.status != 'cancelled'
    and oi.is_billed = false
    and not exists (
      select 1 from bill_items bi where bi.order_item_id = oi.id
    );

  if v_subtotal = 0 then
    raise exception 'No eligible unbilled items found for this session';
  end if;

  -- ── 7. Calculate proportional discount ───────────────────────────────────
  v_discount := least(coalesce(v_session.discount_amount, 0), v_subtotal);

  -- ── 8. Generate financial year ────────────────────────────────────────────
  if extract(month from current_date) >= 4 then
    v_fy := extract(year from current_date)::text || '-'
         || (extract(year from current_date) + 1)::text;
  else
    v_fy := (extract(year from current_date) - 1)::text || '-'
         || extract(year from current_date)::text;
  end if;

  -- ── 9. Reserve invoice number (uses restaurant.invoice_prefix as sequence key) ──
  insert into invoice_sequences (restaurant_id, financial_year, prefix, last_value)
  values (v_restaurant.id, v_fy, coalesce(nullif(v_restaurant.invoice_prefix, ''), 'INV/'), 1)
  on conflict (restaurant_id, financial_year, prefix)
  do update set
    last_value = invoice_sequences.last_value + 1,
    updated_at = now()
  returning * into v_seq;

  v_invoice_number := v_seq.prefix || v_fy || '-' || lpad(v_seq.last_value::text, 5, '0');

  -- ── 10. Create the bill record (draft totals, will update after items) ────
  insert into bills (
    restaurant_id, session_id, invoice_number,
    status, payment_status,
    -- Restaurant snapshot
    business_name, business_address, business_phone, business_email,
    gstin, fssai_no, pan_no,
    supplier_state_code, place_of_supply_state_code,
    supply_type, reverse_charge,
    -- Tax rate snapshot
    cgst_rate, sgst_rate, igst_rate,
    -- Placeholder totals
    subtotal, discount_amount, taxable_amount,
    cgst_amount, sgst_amount, igst_amount,
    tax_amount, rounding_amount, grand_total,
    created_by, finalized_at, finalized_by
  ) values (
    v_restaurant.id, p_session_id, v_invoice_number,
    'finalized', 'unpaid',
    v_restaurant.name, v_restaurant.address, v_restaurant.phone, v_restaurant.email,
    v_restaurant.gstin, v_restaurant.fssai_no, v_restaurant.pan_no,
    v_restaurant.state_code, v_restaurant.state_code,
    v_supply_type, false,
    v_cgst_rate, v_sgst_rate, v_igst_rate,
    0, 0, 0, 0, 0, 0, 0, 0, 0,
    p_user_id, now(), p_user_id
  ) returning id into v_bill_id;

  -- ── 11. Per-item tax calculation + bill_items insert ─────────────────────
  for v_item in (
    select
      oi.id,
      oi.item_name,
      oi.variant_name,
      oi.unit_price,
      oi.quantity,
      oi.line_total,
      coalesce(mi.hsn_sac_code, '') as hsn_sac_code
    from order_items oi
    join orders o on o.id = oi.order_id
    left join menu_items mi on mi.id = oi.menu_item_id
    where o.session_id = p_session_id
      and o.status != 'cancelled'
      and oi.is_billed = false
      and not exists (
        select 1 from bill_items bi where bi.order_item_id = oi.id
      )
    for update of oi  -- lock order_items rows for this batch
  ) loop
    v_item_gross := v_item.line_total;

    -- Proportional discount per item
    v_item_disc := case
      when v_subtotal > 0 then round(v_item_gross * v_discount / v_subtotal, 2)
      else 0
    end;
    v_item_taxable := v_item_gross - v_item_disc;

    -- Calculate taxes only if GST registered
    if v_restaurant.gst_registered then
      if v_supply_type = 'intra_state' then
        v_item_cgst := round(v_item_taxable * v_cgst_rate / 100, 2);
        v_item_sgst := round(v_item_taxable * v_sgst_rate / 100, 2);
        v_item_igst := 0;
      else
        v_item_cgst := 0;
        v_item_sgst := 0;
        v_item_igst := round(v_item_taxable * v_igst_rate / 100, 2);
      end if;
    else
      v_item_cgst := 0;
      v_item_sgst := 0;
      v_item_igst := 0;
    end if;

    v_item_tax   := v_item_cgst + v_item_sgst + v_item_igst;
    v_item_total := v_item_taxable + v_item_tax;

    -- unique(order_item_id) constraint is the final safety net against duplicates
    insert into bill_items (
      bill_id, order_item_id, item_name, variant_name, hsn_sac_code,
      quantity, unit_price,
      gross_amount, discount_amount, taxable_amount,
      cgst_rate, cgst_amount,
      sgst_rate, sgst_amount,
      igst_rate, igst_amount,
      tax_amount_item, line_total
    ) values (
      v_bill_id, v_item.id, v_item.item_name, v_item.variant_name, v_item.hsn_sac_code,
      v_item.quantity, v_item.unit_price,
      v_item_gross, v_item_disc, v_item_taxable,
      v_cgst_rate, v_item_cgst,
      v_sgst_rate, v_item_sgst,
      v_igst_rate, v_item_igst,
      v_item_tax, v_item_total
    );

    -- Accumulate bill-level totals from item-level values (no separate recalculation)
    v_taxable_total := v_taxable_total + v_item_taxable;
    v_cgst_total    := v_cgst_total + v_item_cgst;
    v_sgst_total    := v_sgst_total + v_item_sgst;
    v_igst_total    := v_igst_total + v_item_igst;
    v_tax_total     := v_tax_total + v_item_tax;
  end loop;

  -- ── 12. Compute grand total with rounding ──────────────────────────────────
  v_grand_total := round(v_taxable_total + v_tax_total);
  v_rounding    := v_grand_total - (v_taxable_total + v_tax_total);

  -- ── 13. Update bill with final accumulated totals ─────────────────────────
  update bills set
    subtotal        = v_subtotal,
    discount_amount = v_discount,
    taxable_amount  = v_taxable_total,
    cgst_amount     = v_cgst_total,
    sgst_amount     = v_sgst_total,
    igst_amount     = v_igst_total,
    tax_amount      = v_tax_total,
    rounding_amount = v_rounding,
    grand_total     = v_grand_total
  where id = v_bill_id;

  -- ── 14. Mark order_items as billed ────────────────────────────────────────
  update order_items oi
  set is_billed = true, bill_id = v_bill_id
  from orders o
  where o.id = oi.order_id
    and o.session_id = p_session_id
    and o.status != 'cancelled'
    and oi.is_billed = false;

  -- ── 15. Advance session to bill_requested ─────────────────────────────────
  update dining_sessions
  set status = 'bill_requested'
  where id = p_session_id;

  -- ── 16. Audit log ─────────────────────────────────────────────────────────
  insert into audit_logs (restaurant_id, user_id, action, entity_type, entity_id)
  values (v_restaurant.id, p_user_id, 'bill_generated', 'bills', v_bill_id);

  return jsonb_build_object(
    'success', true,
    'bill_id', v_bill_id,
    'invoice_number', v_invoice_number,
    'already_exists', false
  );
end;
$$;
