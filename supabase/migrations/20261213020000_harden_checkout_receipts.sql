-- Harden checkout and receipt access.

alter table public.orders
  add column if not exists receipt_token text,
  add column if not exists idempotency_key text,
  add column if not exists stock_reserved_until timestamptz;

update public.orders
set receipt_token = replace(gen_random_uuid()::text, '-', '')
where nullif(btrim(receipt_token), '') is null;

alter table public.orders
  alter column receipt_token set not null,
  alter column receipt_token set default replace(gen_random_uuid()::text, '-', '');

create unique index if not exists orders_idempotency_key_unique
  on public.orders(idempotency_key)
  where idempotency_key is not null;

create unique index if not exists orders_receipt_token_unique
  on public.orders(receipt_token);

create table if not exists public.order_stock_reservations (
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null references public.products(id),
  quantity integer not null check (quantity > 0),
  reserved_until timestamptz not null,
  primary key (order_id, product_id)
);

create index if not exists order_stock_reservations_product_expiry_idx
  on public.order_stock_reservations(product_id, reserved_until);

alter table public.order_stock_reservations enable row level security;

-- Payment slips are private. Keep the object key in orders, not a public URL.
update storage.buckets
set public = false
where id = 'public-assets';

drop policy if exists "Admin can view payment slips" on storage.objects;
create policy "Admin can view payment slips"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'public-assets'
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

drop policy if exists "Admin can delete payment slips" on storage.objects;
create policy "Admin can delete payment slips"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'public-assets'
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    )
  );

drop function if exists public.create_store_order(text, text, text, text, jsonb);
create or replace function public.create_store_order(
  p_customer_name text,
  p_customer_phone text,
  p_customer_address text,
  p_payment_slip_path text,
  p_items jsonb,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  existing_order record;
  product_name text;
  product_price numeric;
  product_stock integer;
  reserved_quantity integer;
  new_order_id uuid;
  new_order_number text;
  new_receipt_token text;
  calculated_subtotal numeric := 0;
  expires_at timestamptz := clock_timestamp() + interval '30 minutes';
begin
  if nullif(trim(p_customer_name), '') is null
    or nullif(trim(p_customer_phone), '') is null
    or nullif(trim(p_customer_address), '') is null
    or p_payment_slip_path !~* '^payment-slips/[0-9a-f-]{36}\.(jpg|jpeg|png|webp|gif)$'
  then
    raise exception 'Customer details and a valid private payment slip are required.';
  end if;

  if p_idempotency_key is not null then
    if length(p_idempotency_key) < 16 or length(p_idempotency_key) > 128 then
      raise exception 'Invalid checkout idempotency key.';
    end if;
    select id, order_number, receipt_token
    into existing_order
    from public.orders
    where idempotency_key = p_idempotency_key;
    if found then
      return jsonb_build_object(
        'id', existing_order.id,
        'order_number', existing_order.order_number,
        'receipt_token', existing_order.receipt_token
      );
    end if;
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
    where jsonb_typeof(value->'id') is distinct from 'string'
      or (value->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or jsonb_typeof(value->'quantity') is distinct from 'number'
      or (value->>'quantity') !~ '^[1-9][0-9]*$'
      or jsonb_typeof(value->'unit_price') is distinct from 'number'
      or (value->>'unit_price') !~ '^(0|[1-9][0-9]*)(\.[0-9]+)?$'
  ) then
    raise exception 'Each item requires a valid product ID and positive whole-number quantity.';
  end if;

  delete from public.order_stock_reservations
  where reserved_until < clock_timestamp();

  for item in
    select (value->>'id')::uuid as product_id,
           sum((value->>'quantity')::bigint)::integer as quantity
    from jsonb_array_elements(p_items) as requested(value)
    group by (value->>'id')::uuid
  loop
    select p.name, p.price, p.stock
    into product_name, product_price, product_stock
    from public.products p
    where p.id = item.product_id
    for update;

    if not found then
      raise exception 'One or more products are no longer available.';
    end if;

    select coalesce(sum(reservation.quantity), 0)
    into reserved_quantity
    from public.order_stock_reservations reservation
    where reservation.product_id = item.product_id
      and reservation.reserved_until >= clock_timestamp();

    if product_stock - reserved_quantity < item.quantity then
      raise exception 'INSUFFICIENT_STOCK: product % has insufficient stock.', item.product_id;
    end if;

    if exists (
      select 1
      from jsonb_array_elements(p_items) as requested(value)
      where (value->>'id')::uuid = item.product_id
        and (value->>'unit_price')::numeric <> product_price
    ) then
      raise exception 'The price for product % has changed. Refresh the store and review your cart.', item.product_id;
    end if;

    calculated_subtotal := calculated_subtotal + product_price * item.quantity;
  end loop;

  new_order_id := gen_random_uuid();
  new_order_number := 'YEIN-' ||
    to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDD-HH24MISS-MS') ||
    '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  new_receipt_token := replace(gen_random_uuid()::text, '-', '');

  insert into public.orders (
    id, user_id, order_number, receipt_token, idempotency_key,
    status, payment_method, payment_status, subtotal, shipping_fee,
    total, payment_slip_url, customer_name, customer_phone, customer_address,
    stock_reserved_until
  ) values (
    new_order_id, auth.uid(), new_order_number, new_receipt_token, p_idempotency_key,
    'pending', 'bank_transfer', 'pending', calculated_subtotal, 0,
    calculated_subtotal, p_payment_slip_path, trim(p_customer_name),
    trim(p_customer_phone), trim(p_customer_address), expires_at
  );

  for item in
    select (value->>'id')::uuid as product_id,
           sum((value->>'quantity')::bigint)::integer as quantity
    from jsonb_array_elements(p_items) as requested(value)
    group by (value->>'id')::uuid
  loop
    insert into public.order_stock_reservations(order_id, product_id, quantity, reserved_until)
    values (new_order_id, item.product_id, item.quantity, expires_at);

    select p.name, p.price
    into product_name, product_price
    from public.products p
    where p.id = item.product_id;

    insert into public.order_items(order_id, product_id, name, quantity, unit_price)
    values (new_order_id, item.product_id, product_name, item.quantity, product_price);
  end loop;

  return jsonb_build_object(
    'id', new_order_id,
    'order_number', new_order_number,
    'receipt_token', new_receipt_token,
    'subtotal', calculated_subtotal,
    'total', calculated_subtotal
  );
end;
$$;

revoke all on function public.create_store_order(text, text, text, text, jsonb, text) from public;
grant execute on function public.create_store_order(text, text, text, text, jsonb, text) to anon, authenticated;

drop function if exists public.get_store_receipt(uuid);
drop function if exists public.get_store_receipt(uuid, text);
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

create or replace function public.verify_store_order_payment_by_id(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  order_total numeric;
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
end;
$$;

revoke all on function public.verify_store_order_payment_by_id(uuid) from public, anon, authenticated;
grant execute on function public.verify_store_order_payment_by_id(uuid) to service_role;

create or replace function public.verify_store_order_payment(p_order_id uuid, p_items jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  reservation record;
  updated_count integer;
begin
  select payment_status
  into current_status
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
      stock_reserved_until = null
  where id = p_order_id;
end;
$$;

revoke all on function public.verify_store_order_payment(uuid, jsonb) from public, anon;
grant execute on function public.verify_store_order_payment(uuid, jsonb) to authenticated;

create or replace function public.release_expired_store_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  released_count integer;
begin
  delete from public.order_stock_reservations
  where reserved_until < clock_timestamp();
  get diagnostics released_count = row_count;
  update public.orders
  set stock_reserved_until = null
  where stock_reserved_until < clock_timestamp()
    and payment_status = 'pending';
  return released_count;
end;
$$;

revoke all on function public.release_expired_store_reservations() from public, anon;
grant execute on function public.release_expired_store_reservations() to service_role;

create or replace function public.get_pos_receipt_token(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select receipt_token
  from public.orders
  where id = p_order_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'admin'
    );
$$;

revoke all on function public.get_pos_receipt_token(uuid) from public, anon;
grant execute on function public.get_pos_receipt_token(uuid) to authenticated;
