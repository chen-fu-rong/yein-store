-- Deep-audit hardening: RLS for orders / order_items / profiles, admin guards
-- and ledger consistency for payment RPCs, quotation-safe stock handling,
-- signed payment adjustments, and receipt fields required by notify-order.
--
-- Apply after 20261215093000_order_channel_naming.sql in the Supabase SQL Editor.

-- ---------------------------------------------------------------------------
-- 1. Helper + row level security
-- ---------------------------------------------------------------------------

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  );
$$;

revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated, service_role;

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.profiles enable row level security;

-- Orders: admins manage everything; signed-in customers only see their own.
drop policy if exists orders_admin_all on public.orders;
create policy orders_admin_all
  on public.orders
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists orders_customer_select on public.orders;
create policy orders_customer_select
  on public.orders
  for select
  to authenticated
  using (user_id = (select auth.uid()));

-- Order items follow the parent order visibility.
drop policy if exists order_items_admin_all on public.order_items;
create policy order_items_admin_all
  on public.order_items
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists order_items_customer_select on public.order_items;
create policy order_items_customer_select
  on public.order_items
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.orders
      where orders.id = order_items.order_id
        and orders.user_id = (select auth.uid())
    )
  );

-- Profiles: self read only, admins manage all. Never expose every profile to anon.
drop policy if exists profiles_self_select on public.profiles;
create policy profiles_self_select
  on public.profiles
  for select
  to authenticated
  using (id = (select auth.uid()));

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all
  on public.profiles
  for all
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- 2. Receipt RPC: include payment method/slip fields, require token overload
-- ---------------------------------------------------------------------------

drop function if exists public.get_store_receipt(uuid);

create or replace function public.get_store_receipt(p_order_id uuid, p_receipt_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', orders.id,
    'order_number', orders.order_number,
    'order_code', orders.order_code,
    'created_at', orders.created_at,
    'customer_name', coalesce(orders.customer_name, ''),
    'customer_phone', coalesce(orders.customer_phone, ''),
    'customer_address', coalesce(orders.customer_address, ''),
    'customer_handle', coalesce(orders.customer_handle, ''),
    'payment_status', orders.payment_status,
    'status', orders.status,
    'payment_method', coalesce(orders.payment_method, ''),
    'payment_slip_url', coalesce(orders.payment_slip_url, ''),
    'order_source', orders.order_source,
    'document_type', coalesce(orders.document_type, 'receipt'),
    'quotation_status', orders.quotation_status,
    'quotation_deposit', orders.quotation_deposit,
    'discount_amount', orders.discount_amount,
    'subtotal', orders.subtotal,
    'shipping_fee', orders.shipping_fee,
    'paid_amount', orders.paid_amount,
    'balance_due', orders.balance_due,
    'total', orders.total,
    'payments', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', order_payments.id,
          'amount', order_payments.amount,
          'payment_type', order_payments.payment_type,
          'note', coalesce(order_payments.note, ''),
          'recorded_at', order_payments.recorded_at
        ) order by order_payments.recorded_at desc
      )
      from public.order_payments
      where order_payments.order_id = orders.id
    ), '[]'::jsonb),
    'order_items', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'name', order_items.name,
          'quantity', order_items.quantity,
          'unit_price', order_items.unit_price,
          'product_id', order_items.product_id,
          'needs_3d_printing', order_items.needs_3d_printing
        ) order by order_items.id
      )
      from public.order_items
      where order_items.order_id = orders.id
    ), '[]'::jsonb)
  )
  from public.orders
  where orders.id = p_order_id
    and orders.receipt_token = p_receipt_token;
$$;

revoke all on function public.get_store_receipt(uuid, text) from public, anon, authenticated;
grant execute on function public.get_store_receipt(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. Store payment verification: admin guard + paid_amount + ledger
-- ---------------------------------------------------------------------------

create or replace function public.verify_store_order_payment(p_order_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  order_total numeric;
  missing_payment numeric;
  reservation record;
  updated_count integer;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select payment_status, total
  into current_status, order_total
  from public.orders
  where id = p_order_id
  for update;

  if not found then raise exception 'Order not found.'; end if;
  if current_status = 'verified' then
    delete from public.order_stock_reservations where order_id = p_order_id;
    return;
  end if;
  if current_status <> 'pending' then
    raise exception 'Only pending payments can be verified.';
  end if;

  for reservation in
    select product_id, sum(quantity)::integer as quantity
    from public.order_stock_reservations
    where order_id = p_order_id
    group by product_id
  loop
    update public.products
    set stock = stock - reservation.quantity
    where id = reservation.product_id
      and stock >= reservation.quantity;
    get diagnostics updated_count = row_count;
    if updated_count = 0 then
      raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.', reservation.product_id;
    end if;
  end loop;

  if not exists (
    select 1 from public.order_stock_reservations where order_id = p_order_id
  ) then
    for reservation in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where order_id = p_order_id
        and product_id is not null
      group by product_id
    loop
      update public.products
      set stock = stock - reservation.quantity
      where id = reservation.product_id
        and stock >= reservation.quantity;
      get diagnostics updated_count = row_count;
      if updated_count = 0 then
        raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.', reservation.product_id;
      end if;
    end loop;
  end if;

  delete from public.order_stock_reservations where order_id = p_order_id;

  update public.orders
  set payment_status = 'verified',
      paid_amount = order_total,
      stock_reserved_until = null
  where id = p_order_id;

  select greatest(order_total - coalesce(sum(order_payments.amount), 0), 0)
  into missing_payment
  from public.order_payments
  where order_payments.order_id = p_order_id;

  if missing_payment > 0 then
    insert into public.order_payments (order_id, amount, payment_type, note, recorded_by)
    values (p_order_id, missing_payment, 'full', 'Store payment verified', (select auth.uid()));
  end if;
end;
$$;

revoke all on function public.verify_store_order_payment(uuid, jsonb) from public, anon;
grant execute on function public.verify_store_order_payment(uuid, jsonb) to authenticated;

-- System/service verification path used by the Telegram approval webhook.
create or replace function public.verify_store_order_payment_by_id(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  order_total numeric;
  missing_payment numeric;
  reservation record;
  updated_count integer;
begin
  select payment_status, total
  into current_status, order_total
  from public.orders
  where id = p_order_id
  for update;

  if not found then raise exception 'Order not found.'; end if;
  if current_status = 'verified' then
    delete from public.order_stock_reservations where order_id = p_order_id;
    return;
  end if;
  if current_status <> 'pending' then
    raise exception 'Only pending payments can be verified.';
  end if;

  for reservation in
    select product_id, sum(quantity)::integer as quantity
    from public.order_stock_reservations
    where order_id = p_order_id
    group by product_id
  loop
    update public.products
    set stock = stock - reservation.quantity
    where id = reservation.product_id
      and stock >= reservation.quantity;
    get diagnostics updated_count = row_count;
    if updated_count = 0 then
      raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.', reservation.product_id;
    end if;
  end loop;

  if not exists (
    select 1 from public.order_stock_reservations where order_id = p_order_id
  ) then
    for reservation in
      select product_id, sum(quantity)::integer as quantity
      from public.order_items
      where order_id = p_order_id
        and product_id is not null
      group by product_id
    loop
      update public.products
      set stock = stock - reservation.quantity
      where id = reservation.product_id
        and stock >= reservation.quantity;
      get diagnostics updated_count = row_count;
      if updated_count = 0 then
        raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.', reservation.product_id;
      end if;
    end loop;
  end if;

  delete from public.order_stock_reservations where order_id = p_order_id;

  update public.orders
  set payment_status = 'verified',
      paid_amount = order_total,
      stock_reserved_until = null
  where id = p_order_id;

  select greatest(order_total - coalesce(sum(order_payments.amount), 0), 0)
  into missing_payment
  from public.order_payments
  where order_payments.order_id = p_order_id;

  if missing_payment > 0 then
    insert into public.order_payments (order_id, amount, payment_type, note, recorded_by)
    values (p_order_id, missing_payment, 'full', 'Store payment verified', null);
  end if;
end;
$$;

revoke all on function public.verify_store_order_payment_by_id(uuid) from public, anon, authenticated;
grant execute on function public.verify_store_order_payment_by_id(uuid) to service_role;

create or replace function public.reject_store_order_payment(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select payment_status
  into current_status
  from public.orders
  where id = p_order_id
  for update;

  if not found then raise exception 'Order not found.'; end if;
  if current_status = 'rejected' then
    delete from public.order_stock_reservations where order_id = p_order_id;
    return;
  end if;
  if current_status <> 'pending' then
    raise exception 'Only pending payments can be rejected.';
  end if;

  delete from public.order_stock_reservations where order_id = p_order_id;

  update public.orders
  set payment_status = 'rejected',
      stock_reserved_until = null
  where id = p_order_id;
end;
$$;

revoke all on function public.reject_store_order_payment(uuid) from public, anon;
grant execute on function public.reject_store_order_payment(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Quotation-safe creation (no stock validation/deduction on quotations)
-- ---------------------------------------------------------------------------

create or replace function public.create_pos_order(
  p_customer_name text,
  p_customer_phone text,
  p_subtotal numeric,
  p_discount numeric,
  p_items jsonb,
  p_paid_amount numeric default null,
  p_extra_cost numeric default 0,
  p_order_source text default 'walk_in',
  p_customer_address text default null,
  p_customer_handle text default null,
  p_document_type text default 'receipt',
  p_production_cost numeric default 0,
  p_quotation_status text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  new_order_id uuid;
  new_order_number text;
  saved_order_number text;
  saved_order_code text;
  product_name text;
  product_price numeric;
  product_stock integer;
  calculated_subtotal numeric := 0;
  net_total numeric;
  effective_paid numeric;
  effective_extra_cost numeric;
  effective_production_cost numeric;
  new_payment_status text;
  effective_document_type text;
  effective_quotation_status text;
  effective_quotation_deposit numeric;
  updated_count integer;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;
  if nullif(trim(p_customer_name), '') is null then
    raise exception 'Customer name is required.';
  end if;
  if p_subtotal is null or p_subtotal < 0 or p_discount is null or p_discount < 0 then
    raise exception 'Subtotal and discount must be non-negative.';
  end if;
  if p_extra_cost is null or p_extra_cost < 0 then
    raise exception 'Extra cost must be non-negative.';
  end if;
  if p_production_cost is null or p_production_cost < 0 then
    raise exception 'Production cost must be non-negative.';
  end if;
  if p_order_source is null or p_order_source not in (
    'tiktok', 'telegram', 'viber', 'messenger', 'walk_in', 'website'
  ) then
    raise exception 'Invalid order source.';
  end if;

  effective_document_type := lower(coalesce(nullif(trim(p_document_type), ''), 'receipt'));
  if effective_document_type not in ('quotation', 'receipt') then
    raise exception 'Invalid document type.';
  end if;

  if jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) < 1
    or jsonb_array_length(p_items) > 100
  then
    raise exception 'Provide between 1 and 100 order items.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(p_items) as requested(value)
    where jsonb_typeof(value->'name') is distinct from 'string'
      or nullif(trim(value->>'name'), '') is null
      or jsonb_typeof(value->'quantity') is distinct from 'number'
      or (value->>'quantity') !~ '^[1-9][0-9]*$'
      or jsonb_typeof(value->'unit_price') is distinct from 'number'
      or (value->>'unit_price') !~ '^(0|[1-9][0-9]*)(\.[0-9]+)?$'
      or (
        value->'product_id' is distinct from 'null'::jsonb
        and (
          jsonb_typeof(value->'product_id') is distinct from 'string'
          or (value->>'product_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
        )
      )
      or (
        value ? 'needs_3d_printing'
        and jsonb_typeof(value->'needs_3d_printing') is distinct from 'boolean'
      )
  ) then
    raise exception 'Each order line requires a name, positive quantity, valid price, and optional valid product ID and print flag.';
  end if;

  net_total := p_subtotal - p_discount;
  if net_total < 0 then
    raise exception 'Discount cannot exceed the order subtotal.';
  end if;

  for item in
    select (value->>'product_id')::uuid as product_id,
           sum((value->>'quantity')::bigint)::integer as quantity
    from jsonb_array_elements(p_items) as requested(value)
    where jsonb_typeof(value->'product_id') = 'string'
    group by (value->>'product_id')::uuid
  loop
    select products.name, products.price, products.stock
    into product_name, product_price, product_stock
    from public.products
    where products.id = item.product_id
    for update;

    if not found then
      raise exception 'One or more products are no longer available.';
    end if;

    if effective_document_type = 'receipt' and product_stock < item.quantity then
      raise exception 'INSUFFICIENT_STOCK: product % has insufficient stock.', item.product_id;
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_items) as requested(value)
      where jsonb_typeof(value->'product_id') = 'string'
        and (value->>'product_id')::uuid = item.product_id
        and (value->>'unit_price')::numeric <> product_price
    ) then
      raise exception 'The price for product % has changed. Refresh inventory and retry.', item.product_id;
    end if;

    calculated_subtotal := calculated_subtotal + product_price * item.quantity;
  end loop;

  select calculated_subtotal + coalesce(sum(
    (value->>'unit_price')::numeric * (value->>'quantity')::bigint
  ), 0)
  into calculated_subtotal
  from jsonb_array_elements(p_items) as requested(value)
  where jsonb_typeof(value->'product_id') is distinct from 'string';

  if p_subtotal <> calculated_subtotal then
    raise exception 'Order subtotal does not match its item prices.';
  end if;

  effective_extra_cost := coalesce(p_extra_cost, 0);
  effective_production_cost := coalesce(p_production_cost, 0);

  if effective_document_type = 'quotation' then
    effective_quotation_deposit := greatest(coalesce(p_paid_amount, 0), 0);
    effective_paid := 0;
    if effective_quotation_deposit > net_total then
      raise exception 'Requested deposit cannot exceed the order total.';
    end if;
  else
    effective_quotation_deposit := null;
    effective_paid := coalesce(p_paid_amount, net_total);
    if effective_paid < 0 or effective_paid > net_total then
      raise exception 'Paid amount must be between zero and the order total.';
    end if;
  end if;

  new_payment_status := case
    when effective_paid >= net_total then 'verified'
    when effective_paid > 0 then 'deposit_paid'
    else 'pending'
  end;

  effective_quotation_status := case
    when effective_document_type <> 'quotation' then null
    else coalesce(nullif(trim(p_quotation_status), ''), 'quoted')
  end;
  if effective_quotation_status is not null
    and effective_quotation_status not in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired')
  then
    raise exception 'Invalid quotation status.';
  end if;

  new_order_id := gen_random_uuid();
  new_order_number := 'YEIN-POS-' ||
    to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDD-HH24MISS-MS') ||
    '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

  insert into public.orders (
    id, user_id, order_number, status, payment_method, payment_status,
    subtotal, discount_amount, shipping_fee, total, payment_slip_url,
    customer_name, customer_phone, customer_address
  ) values (
    new_order_id, auth.uid(), new_order_number, 'pending', 'pos', 'verified',
    calculated_subtotal, p_discount, 0, net_total, null,
    trim(p_customer_name), nullif(trim(p_customer_phone), ''), null
  );

  for item in
    select value
    from jsonb_array_elements(p_items) as requested(value)
  loop
    if jsonb_typeof(item.value->'product_id') = 'string' then
      select products.name, products.price
      into product_name, product_price
      from public.products
      where products.id = (item.value->>'product_id')::uuid;
    else
      product_name := trim(item.value->>'name');
      product_price := (item.value->>'unit_price')::numeric;
    end if;

    insert into public.order_items (
      order_id, product_id, name, quantity, unit_price, needs_3d_printing
    ) values (
      new_order_id,
      case when jsonb_typeof(item.value->'product_id') = 'string'
        then (item.value->>'product_id')::uuid
        else null
      end,
      product_name,
      (item.value->>'quantity')::integer,
      product_price,
      coalesce((item.value->>'needs_3d_printing')::boolean, false)
    );
  end loop;

  -- Ready-made stock is only deducted for real receipts, never for quotations.
  if effective_document_type = 'receipt' then
    for item in
      select order_items.product_id,
             sum(order_items.quantity)::integer as quantity
      from public.order_items
      where order_items.order_id = new_order_id
        and order_items.product_id is not null
      group by order_items.product_id
    loop
      update public.products
      set stock = stock - item.quantity
      where id = item.product_id
        and stock >= item.quantity;
      get diagnostics updated_count = row_count;
      if updated_count = 0 then
        raise exception 'INSUFFICIENT_STOCK: product % has insufficient stock.', item.product_id;
      end if;
    end loop;
  end if;

  update public.orders
  set payment_status = new_payment_status,
      paid_amount = effective_paid,
      extra_cost = effective_extra_cost,
      actual_cost = effective_extra_cost + effective_production_cost,
      net_profit = net_total - (effective_extra_cost + effective_production_cost),
      order_source = p_order_source,
      customer_address = nullif(trim(p_customer_address), ''),
      customer_handle = nullif(trim(p_customer_handle), ''),
      document_type = effective_document_type,
      quotation_status = effective_quotation_status,
      quotation_deposit = effective_quotation_deposit
  where id = new_order_id;

  if effective_paid > 0 then
    insert into public.order_payments (order_id, amount, payment_type, note, recorded_by)
    values (
      new_order_id,
      effective_paid,
      case when effective_paid >= net_total then 'full' else 'deposit' end,
      case when effective_document_type = 'quotation'
        then 'Initial quotation payment'
        else 'Initial POS payment'
      end,
      auth.uid()
    );
  end if;

  select orders.order_number, orders.order_code
  into saved_order_number, saved_order_code
  from public.orders
  where orders.id = new_order_id;

  return jsonb_build_object(
    'id', new_order_id,
    'order_number', saved_order_number,
    'order_code', saved_order_code,
    'paid_amount', effective_paid,
    'balance_due', greatest(net_total - effective_paid, 0),
    'document_type', effective_document_type,
    'quotation_status', effective_quotation_status,
    'quotation_deposit', effective_quotation_deposit
  );
end;
$$;

revoke all on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric, text
) from public, anon;
grant execute on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric, text
) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Signed adjustments in the payment ledger + clamped/backdated recording
-- ---------------------------------------------------------------------------

do $$
declare
  payment_constraint record;
begin
  for payment_constraint in
    select constraints.conname
    from pg_constraint as constraints
    where constraints.conrelid = 'public.order_payments'::regclass
      and constraints.contype = 'c'
      and pg_get_constraintdef(constraints.oid) ilike '%amount%'
  loop
    execute format(
      'alter table public.order_payments drop constraint %I',
      payment_constraint.conname
    );
  end loop;
end;
$$;

alter table public.order_payments
  add constraint order_payments_amount_nonzero_check check (amount <> 0);

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_additional_payment numeric,
  p_note text default null,
  p_recorded_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_paid numeric;
  order_total numeric;
  order_status text;
  order_payment_status text;
  order_document_type text;
  order_quotation_status text;
  new_paid numeric;
  applied_payment numeric;
  new_payment_status text;
  effective_note text;
  effective_recorded_at timestamptz;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  if p_additional_payment is null or p_additional_payment <= 0 then
    raise exception 'Additional payment must be greater than zero.';
  end if;

  select orders.paid_amount, orders.total, orders.status, orders.payment_status,
         coalesce(orders.document_type, 'receipt'), orders.quotation_status
  into current_paid, order_total, order_status, order_payment_status,
       order_document_type, order_quotation_status
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if order_status = 'cancelled' or order_payment_status = 'rejected' then
    raise exception 'Cannot record a payment on a cancelled or rejected order.';
  end if;
  if order_document_type = 'quotation'
    and order_quotation_status in ('cancelled', 'expired')
  then
    raise exception 'Cannot record a payment on a cancelled or expired quotation.';
  end if;

  effective_recorded_at := coalesce(p_recorded_at, now());
  if effective_recorded_at > now() + interval '5 minutes' then
    raise exception 'Payment date cannot be in the future.';
  end if;

  new_paid := least(current_paid + p_additional_payment, order_total);
  applied_payment := new_paid - current_paid;
  if applied_payment <= 0 then
    raise exception 'This order is already fully paid.';
  end if;

  new_payment_status := case
    when new_paid >= order_total then 'verified'
    when new_paid > 0 then 'deposit_paid'
    else 'pending'
  end;

  effective_note := nullif(trim(coalesce(p_note, '')), '');

  update public.orders
  set paid_amount = new_paid,
      payment_status = new_payment_status
  where id = p_order_id;

  insert into public.order_payments (
    order_id,
    amount,
    payment_type,
    note,
    recorded_at,
    recorded_by
  ) values (
    p_order_id,
    applied_payment,
    case when new_paid >= order_total then 'balance' else 'deposit' end,
    coalesce(effective_note, 'Payment recorded from POS'),
    effective_recorded_at,
    auth.uid()
  );

  return jsonb_build_object(
    'paid_amount', new_paid,
    'balance_due', greatest(order_total - new_paid, 0),
    'payment_status', new_payment_status,
    'recorded_amount', applied_payment
  );
end;
$$;

revoke all on function public.record_order_payment(uuid, numeric, text, timestamptz) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric, text, timestamptz) to authenticated;

-- POS order edit: a reduction writes a negative adjustment row so the ledger
-- sum always reconciles with paid_amount.
create or replace function public.update_pos_order_details(
  p_order_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_customer_handle text,
  p_order_source text,
  p_discount numeric,
  p_paid_amount numeric,
  p_actual_cost numeric default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order record;
  new_total numeric;
  new_payment_status text;
  payment_delta numeric;
  effective_actual_cost numeric;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  if nullif(trim(p_customer_name), '') is null then
    raise exception 'Customer name is required.';
  end if;
  if p_order_source is null or p_order_source not in (
    'website', 'tiktok', 'telegram', 'viber', 'messenger', 'walk_in'
  ) then
    raise exception 'Invalid order source.';
  end if;

  select *
  into current_order
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if p_discount is null or p_discount < 0 or p_discount > current_order.subtotal then
    raise exception 'Discount must be between zero and the order subtotal.';
  end if;

  new_total := current_order.subtotal - p_discount;
  if p_paid_amount is null or p_paid_amount < 0 or p_paid_amount > new_total then
    raise exception 'Paid amount must be between zero and the new order total.';
  end if;

  effective_actual_cost := coalesce(p_actual_cost, current_order.actual_cost);
  if effective_actual_cost < 0 then
    raise exception 'Actual cost must be non-negative.';
  end if;

  new_payment_status := case
    when current_order.payment_status = 'rejected' then 'rejected'
    when p_paid_amount >= new_total then 'verified'
    when p_paid_amount > 0 then 'deposit_paid'
    else 'pending'
  end;

  update public.orders
  set customer_name = trim(p_customer_name),
      customer_phone = nullif(trim(p_customer_phone), ''),
      customer_address = nullif(trim(p_customer_address), ''),
      customer_handle = nullif(trim(p_customer_handle), ''),
      order_source = p_order_source,
      discount_amount = p_discount,
      total = new_total,
      paid_amount = p_paid_amount,
      payment_status = new_payment_status,
      actual_cost = effective_actual_cost,
      net_profit = new_total - effective_actual_cost
  where id = p_order_id;

  payment_delta := p_paid_amount - coalesce(current_order.paid_amount, 0);
  if payment_delta > 0 then
    insert into public.order_payments (
      order_id, amount, payment_type, note, recorded_by
    ) values (
      p_order_id,
      payment_delta,
      case when p_paid_amount >= new_total then 'balance' else 'deposit' end,
      'Payment adjustment recorded from POS edit',
      auth.uid()
    );
  elsif payment_delta < 0 then
    insert into public.order_payments (
      order_id, amount, payment_type, note, recorded_by
    ) values (
      p_order_id,
      payment_delta,
      'adjustment',
      'Paid amount reduced from POS edit',
      auth.uid()
    );
  end if;

  return jsonb_build_object(
    'id', p_order_id,
    'total', new_total,
    'paid_amount', p_paid_amount,
    'balance_due', greatest(new_total - p_paid_amount, 0),
    'payment_status', new_payment_status,
    'actual_cost', effective_actual_cost,
    'net_profit', new_total - effective_actual_cost
  );
end;
$$;

revoke all on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric, numeric
) from public, anon;
grant execute on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric, numeric
) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Quotation-safe delete, broader archive, admin guards unified
-- ---------------------------------------------------------------------------

create or replace function public.delete_pos_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order record;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select *
  into current_order
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  -- Quotations never deducted ready-made stock, so deleting one never restores it.
  if coalesce(current_order.document_type, 'receipt') <> 'quotation'
    and (
      current_order.payment_method = 'pos'
      or current_order.payment_status in ('verified', 'deposit_paid')
    )
  then
    update public.products
    set stock = stock + restored.quantity
    from (
      select order_items.product_id, sum(order_items.quantity)::integer as quantity
      from public.order_items
      where order_items.order_id = p_order_id
        and order_items.product_id is not null
      group by order_items.product_id
    ) as restored
    where products.id = restored.product_id;
  end if;

  update public.print_runs
  set order_id = null,
      updated_at = now()
  where order_id = p_order_id;

  delete from public.order_items
  where order_items.order_id = p_order_id;

  delete from public.orders
  where orders.id = p_order_id;
end;
$$;

revoke all on function public.delete_pos_order(uuid) from public, anon;
grant execute on function public.delete_pos_order(uuid) to authenticated;

create or replace function public.archive_pos_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  update public.orders
  set pos_archived_at = now()
  where id = p_order_id
    and (
      coalesce(document_type, 'receipt') = 'quotation'
      or status in ('completed', 'shipped')
    );

  if not found then
    raise exception 'Completed or shipped order, or quotation, not found.';
  end if;
end;
$$;

revoke all on function public.archive_pos_order(uuid) from public, anon;
grant execute on function public.archive_pos_order(uuid) to authenticated;
