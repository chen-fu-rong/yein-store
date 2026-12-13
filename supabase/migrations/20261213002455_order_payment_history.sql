alter table public.orders
  add column if not exists document_type text not null default 'receipt';

do $$
declare
  document_constraint record;
begin
  for document_constraint in
    select constraints.conname
    from pg_constraint as constraints
    where constraints.conrelid = 'public.orders'::regclass
      and constraints.contype = 'c'
      and pg_get_constraintdef(constraints.oid) ilike '%document_type%'
  loop
    execute format(
      'alter table public.orders drop constraint %I',
      document_constraint.conname
    );
  end loop;
end;
$$;

alter table public.orders
  add constraint orders_document_type_check
  check (document_type in ('quotation', 'receipt'));

create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  amount numeric not null check (amount > 0),
  payment_type text not null check (payment_type in ('deposit', 'balance', 'full', 'adjustment')),
  note text,
  recorded_at timestamptz not null default now(),
  recorded_by uuid references public.profiles(id) on delete set null
);

create index if not exists order_payments_order_recorded_idx on public.order_payments(order_id, recorded_at desc);

alter table public.order_payments enable row level security;

drop policy if exists "Admins can view order payments" on public.order_payments;
create policy "Admins can view order payments"
  on public.order_payments
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

drop policy if exists "Admins can insert order payments" on public.order_payments;
create policy "Admins can insert order payments"
  on public.order_payments
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

-- Backfill a best-effort initial payment record for existing orders that already have paid amounts.
insert into public.order_payments (order_id, amount, payment_type, note, recorded_at)
select
  o.id,
  o.paid_amount,
  case
    when o.paid_amount >= o.total then 'full'
    else 'deposit'
  end,
  'Backfilled from existing order paid amount',
  coalesce(o.created_at, now())
from public.orders o
where o.paid_amount > 0
  and not exists (
    select 1 from public.order_payments p where p.order_id = o.id
  );

drop function if exists public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text
);
drop function if exists public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text
);

create function public.create_pos_order(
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
  p_document_type text default 'receipt'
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
  new_payment_status text;
  effective_document_type text;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  if p_subtotal is null or p_discount is null then
    raise exception 'Subtotal and discount are required.';
  end if;
  if p_extra_cost is null or p_extra_cost < 0 then
    raise exception 'Extra cost must be non-negative.';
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
  effective_paid := coalesce(p_paid_amount, net_total);
  effective_extra_cost := coalesce(p_extra_cost, 0);

  if net_total < 0 or effective_paid < 0 or effective_paid > net_total then
    raise exception 'Paid amount must be between zero and the order total.';
  end if;

  new_payment_status := case
    when effective_paid >= net_total then 'verified'
    when effective_paid > 0 then 'deposit_paid'
    else 'pending'
  end;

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
      actual_cost = effective_extra_cost,
      net_profit = net_total - effective_extra_cost,
      order_source = p_order_source,
      customer_address = nullif(trim(p_customer_address), ''),
      customer_handle = nullif(trim(p_customer_handle), ''),
      document_type = effective_document_type
  where id = new_order_id;

  if effective_paid > 0 then
    insert into public.order_payments (
      order_id,
      amount,
      payment_type,
      note,
      recorded_by
    ) values (
      new_order_id,
      effective_paid,
      case when effective_paid >= net_total then 'full' else 'deposit' end,
      case when effective_document_type = 'quotation' then 'Initial quotation payment' else 'Initial POS payment' end,
      auth.uid()
    );
  end if;

  return result || jsonb_build_object(
    'order_code',
    (select orders.order_code from public.orders where orders.id = new_order_id),
    'paid_amount',
    effective_paid,
    'balance_due',
    greatest(net_total - effective_paid, 0),
    'document_type',
    effective_document_type
  );
end;
$$;

revoke all on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text
) from public, anon;
grant execute on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text
) to authenticated;

create or replace function public.record_order_payment(
  p_order_id uuid,
  p_additional_payment numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_paid numeric;
  order_total numeric;
  new_paid numeric;
  new_payment_status text;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  if p_additional_payment is null or p_additional_payment <= 0 then
    raise exception 'Additional payment must be greater than zero.';
  end if;

  select orders.paid_amount, orders.total
  into current_paid, order_total
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  new_paid := least(current_paid + p_additional_payment, order_total);
  new_payment_status := case
    when new_paid >= order_total then 'verified'
    when new_paid > 0 then 'deposit_paid'
    else 'pending'
  end;

  update public.orders
  set paid_amount = new_paid,
      payment_status = new_payment_status
  where id = p_order_id;

  insert into public.order_payments (
    order_id,
    amount,
    payment_type,
    note,
    recorded_by
  ) values (
    p_order_id,
    p_additional_payment,
    case when new_paid >= order_total then 'balance' else 'deposit' end,
    'Payment recorded from POS',
    auth.uid()
  );

  return jsonb_build_object(
    'paid_amount', new_paid,
    'balance_due', greatest(order_total - new_paid, 0),
    'payment_status', new_payment_status
  );
end;
$$;

revoke all on function public.record_order_payment(uuid, numeric) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric) to authenticated;

create or replace function public.update_pos_order_details(
  p_order_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_customer_handle text,
  p_order_source text,
  p_discount numeric,
  p_paid_amount numeric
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
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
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
      net_profit = new_total - actual_cost
  where id = p_order_id;

  payment_delta := p_paid_amount - current_order.paid_amount;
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
      abs(payment_delta),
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
    'payment_status', new_payment_status
  );
end;
$$;

revoke all on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric
) from public, anon;
grant execute on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric
) to authenticated;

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
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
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
        select 1
        from public.order_items
        where order_items.order_id = orders.id
          and order_items.needs_3d_printing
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
