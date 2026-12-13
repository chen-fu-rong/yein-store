-- Quotation lifecycle + backdated payments.
-- Run after 20261213001825_order_document_type.sql,
-- 20261213002455_order_payment_history.sql,
-- 20261213004500_fix_pos_actual_cost.sql and
-- 20261213010000_record_order_payment_details.sql.

create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount > 0),
  payment_type text not null check (payment_type in ('deposit', 'balance', 'full', 'adjustment')),
  note text,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references public.profiles(id) on delete set null
);

create index if not exists order_payments_order_recorded_idx
  on public.order_payments(order_id, recorded_at desc);

alter table public.orders add column if not exists quotation_status text;
alter table public.orders add column if not exists quotation_deposit numeric;

update public.orders
set quotation_status = case
  when coalesce(document_type, 'receipt') <> 'quotation' then null
  when status = 'cancelled' then 'cancelled'
  when status = 'completed' or status = 'shipped' then 'converted'
  when coalesce(paid_amount, 0) > 0 then 'confirmed'
  else 'quoted'
end
where quotation_status is null
   or quotation_status not in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired');

do $$
declare
  quote_constraint record;
begin
  for quote_constraint in
    select constraints.conname
    from pg_constraint as constraints
    where constraints.conrelid = 'public.orders'::regclass
      and constraints.contype = 'c'
      and pg_get_constraintdef(constraints.oid) ilike '%quotation_status%'
  loop
    execute format(
      'alter table public.orders drop constraint %I',
      quote_constraint.conname
    );
  end loop;
end;
$$;

alter table public.orders
  add constraint orders_quotation_status_check
  check (
    quotation_status is null
    or quotation_status in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired')
  );

create index if not exists orders_quotation_status_idx on public.orders(quotation_status);

-- Keep only the full create_pos_order overload so PostgREST never has to
-- choose between ambiguous signatures; defaults cover the shorter call shapes.
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric);
drop function if exists public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric, text);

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
  result jsonb;
  new_order_id uuid;
  net_total numeric;
  effective_paid numeric;
  effective_extra_cost numeric;
  effective_production_cost numeric;
  new_payment_status text;
  effective_document_type text;
  effective_quotation_status text;
  effective_quotation_deposit numeric;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;
  if p_subtotal is null or p_discount is null then
    raise exception 'Subtotal and discount are required.';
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

  net_total := p_subtotal - p_discount;
  effective_extra_cost := coalesce(p_extra_cost, 0);
  effective_production_cost := coalesce(p_production_cost, 0);

  -- On a quotation the payment figure means "amount requested upfront", not
  -- money received; real payments are recorded later through the ledger.
  if effective_document_type = 'quotation' then
    effective_quotation_deposit := greatest(coalesce(p_paid_amount, 0), 0);
    effective_paid := 0;
  else
    effective_quotation_deposit := null;
    effective_paid := coalesce(p_paid_amount, net_total);
  end if;

  if net_total < 0
    or effective_paid < 0
    or effective_paid > net_total
    or coalesce(effective_quotation_deposit, 0) > net_total then
    raise exception 'Paid amount must be between zero and the order total.';
  end if;

  new_payment_status := case
    when effective_paid >= net_total then 'verified'
    when effective_paid > 0 then 'deposit_paid'
    else 'pending'
  end;

  effective_quotation_status := case
    when effective_document_type <> 'quotation' then null
    else coalesce(
      nullif(trim(p_quotation_status), ''),
      case when effective_paid > 0 then 'confirmed' else 'quoted' end
    )
  end;
  if effective_quotation_status is not null
    and effective_quotation_status not in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired')
  then
    raise exception 'Invalid quotation status.';
  end if;

  result := public.create_pos_order_legacy(
    p_customer_name,
    p_customer_phone,
    p_subtotal,
    p_discount,
    p_items
  );
  new_order_id := (result->>'id')::uuid;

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

  -- A quotation reserves nothing: put back any ready-made stock the legacy
  -- checkout path deducted, so cancelled quotes never leak inventory.
  if effective_document_type = 'quotation' then
    update public.products
    set stock = stock + reserved.quantity
    from (
      select order_items.product_id, sum(order_items.quantity)::integer as quantity
      from public.order_items
      where order_items.order_id = new_order_id
        and order_items.product_id is not null
      group by order_items.product_id
    ) as reserved
    where public.products.id = reserved.product_id;
  end if;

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

  return result || jsonb_build_object(
    'order_code', (select orders.order_code from public.orders where orders.id = new_order_id),
    'paid_amount', effective_paid,
    'balance_due', greatest(net_total - effective_paid, 0),
    'document_type', effective_document_type,
    'quotation_status', effective_quotation_status,
    'quotation_deposit', effective_quotation_deposit
  );
end;
$$;

revoke all on function public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric, text) from public, anon;
grant execute on function public.create_pos_order(text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric, text) to authenticated;

-- Quotation status is kept independent from the print workflow status, so
-- cancelling or expiring a quotation never hides it from the POS record list.
create or replace function public.set_pos_order_quotation_status(
  p_order_id uuid,
  p_quotation_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  effective_status text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  if not exists (select 1 from public.orders where orders.id = p_order_id) then
    raise exception 'Order not found.';
  end if;

  effective_status := lower(trim(coalesce(p_quotation_status, '')));
  if effective_status not in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired') then
    raise exception 'Invalid quotation status.';
  end if;

  update public.orders
  set document_type = 'quotation',
      quotation_status = effective_status
  where id = p_order_id;

  return jsonb_build_object(
    'id', p_order_id,
    'document_type', 'quotation',
    'quotation_status', effective_status
  );
end;
$$;

revoke all on function public.set_pos_order_quotation_status(uuid, text) from public, anon;
grant execute on function public.set_pos_order_quotation_status(uuid, text) to authenticated;

create or replace function public.get_pos_order_board()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  board jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.profiles where profiles.id = (select auth.uid()) and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'id', orders.id,
      'order_number', orders.order_number,
      'order_code', orders.order_code,
      'customer_name', orders.customer_name,
      'customer_phone', coalesce(orders.customer_phone, ''),
      'customer_address', coalesce(orders.customer_address, ''),
      'customer_handle', coalesce(orders.customer_handle, ''),
      'order_source', orders.order_source,
      'document_type', coalesce(orders.document_type, 'receipt'),
      'quotation_status', orders.quotation_status,
      'quotation_deposit', orders.quotation_deposit,
      'subtotal', orders.subtotal,
      'discount_amount', orders.discount_amount,
      'total', orders.total,
      'paid_amount', orders.paid_amount,
      'balance_due', orders.balance_due,
      'extra_cost', orders.extra_cost,
      'actual_cost', orders.actual_cost,
      'net_profit', orders.net_profit,
      'status', orders.status,
      'payment_status', orders.payment_status,
      'payments', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', order_payments.id,
          'amount', order_payments.amount,
          'payment_type', order_payments.payment_type,
          'note', coalesce(order_payments.note, ''),
          'recorded_at', order_payments.recorded_at
        ) order by order_payments.recorded_at desc)
        from public.order_payments
        where order_payments.order_id = orders.id
      ), '[]'::jsonb),
      'order_items', coalesce((
        select jsonb_agg(jsonb_build_object(
          'name', order_items.name,
          'quantity', order_items.quantity,
          'product_id', order_items.product_id,
          'needs_3d_printing', order_items.needs_3d_printing
        ) order by order_items.id)
        from public.order_items
        where order_items.order_id = orders.id
      ), '[]'::jsonb)
    ) order by orders.created_at desc
  ), '[]'::jsonb)
  into board
  from public.orders
  where orders.payment_status in ('pending', 'verified', 'deposit_paid')
    and orders.status in ('pending', 'printing', 'completed', 'shipped')
    and orders.pos_archived_at is null
    and (
      exists (
        select 1 from public.order_items
        where order_items.order_id = orders.id and order_items.needs_3d_printing
      )
      or coalesce(orders.document_type, 'receipt') = 'quotation'
    );

  return board;
end;
$$;

revoke all on function public.get_pos_order_board() from public, anon;
grant execute on function public.get_pos_order_board() to authenticated;

create or replace function public.get_store_receipt(p_order_id uuid)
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
    'payment_method', orders.payment_method,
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
  where orders.id = p_order_id;
$$;

revoke all on function public.get_store_receipt(uuid) from public;
grant execute on function public.get_store_receipt(uuid) to anon, authenticated;

-- Quotations can be archived at any lifecycle stage (they are documents, not
-- print jobs), so the board can be cleared once a quote is settled or dropped.
create or replace function public.archive_pos_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  update public.orders
  set pos_archived_at = now()
  where id = p_order_id
    and (
      coalesce(document_type, 'receipt') = 'quotation'
      or (
        status in ('completed', 'shipped')
        and exists (
          select 1 from public.order_items
          where order_items.order_id = p_order_id
            and order_items.product_id is null
        )
      )
    );

  if not found then
    raise exception 'Completed custom print order or quotation not found.';
  end if;
end;
$$;

revoke all on function public.archive_pos_order(uuid) from public, anon;
grant execute on function public.archive_pos_order(uuid) to authenticated;

-- Keep quotation lifecycle consistent when payments or order status change.
create or replace function public.sync_order_quotation_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(new.document_type, 'receipt') <> 'quotation' then
    new.quotation_status := null;
    return new;
  end if;

  -- Never override an explicit cancel/expire choice.
  if new.quotation_status in ('cancelled', 'expired') then
    return new;
  end if;

  if new.status = 'cancelled' then
    new.quotation_status := 'cancelled';
  elsif new.status in ('completed', 'shipped') then
    new.quotation_status := 'converted';
  elsif coalesce(new.total, 0) > 0 and coalesce(new.paid_amount, 0) >= new.total then
    new.quotation_status := 'converted';
  elsif coalesce(new.paid_amount, 0) > 0
    and coalesce(new.quotation_status, 'draft') in ('draft', 'quoted') then
    new.quotation_status := 'confirmed';
  elsif new.quotation_status is null then
    new.quotation_status := 'quoted';
  end if;

  return new;
end;
$$;

drop trigger if exists sync_order_quotation_status on public.orders;
create trigger sync_order_quotation_status
before insert or update of document_type, quotation_status, status, paid_amount, total
on public.orders
for each row execute function public.sync_order_quotation_status();
