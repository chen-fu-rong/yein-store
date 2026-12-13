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
    and exists (
      select 1
      from public.order_items
      where order_items.order_id = orders.id
        and order_items.needs_3d_printing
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
