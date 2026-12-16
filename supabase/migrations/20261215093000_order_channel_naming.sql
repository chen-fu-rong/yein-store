-- Unified order naming:
--   YEIN-<channel code (max 3 letters)>-<dd/mm/yy>-<standard order code>
-- e.g. YEIN-WEB-17/12/26-ORD-1008, YEIN-VB-17/12/26-ORD-1016
--
-- Channel codes: website=WEB, tiktok=TT, telegram=TG, viber=VB,
-- messenger=MSG, walk_in=WLK.
-- The date is the order's creation date in Asia/Yangon time.
--
-- The short order_code (ORD-####) stays unchanged so slicer filenames and
-- Bambuddy auto-linking keep working exactly as before. order_number is the
-- human-facing name and is kept in sync by a trigger, so every insert path
-- (POS, store checkout, legacy) follows the same convention.

create or replace function public.order_channel_code(p_order_source text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_order_source
    when 'viber' then 'VB'
    when 'tiktok' then 'TT'
    when 'telegram' then 'TG'
    when 'messenger' then 'MSG'
    when 'website' then 'WEB'
    when 'walk_in' then 'WLK'
    else 'GEN'
  end;
$$;

create or replace function public.apply_order_channel_naming()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.order_code is not null and new.order_source is not null then
    new.order_number := 'YEIN-' ||
      public.order_channel_code(new.order_source) || '-' ||
      to_char(coalesce(new.created_at, now()) at time zone 'Asia/Yangon', 'DD/MM/YY') || '-' ||
      new.order_code;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_channel_naming on public.orders;
create trigger orders_channel_naming
  before insert or update of order_source, order_code on public.orders
  for each row execute function public.apply_order_channel_naming();

-- Backfill existing orders so every record follows the same convention.
update public.orders
set order_number = 'YEIN-' ||
  public.order_channel_code(order_source) || '-' ||
  to_char(created_at at time zone 'Asia/Yangon', 'DD/MM/YY') || '-' ||
  order_code
where order_code is not null
  and order_number is distinct from (
    'YEIN-' ||
    public.order_channel_code(order_source) || '-' ||
    to_char(created_at at time zone 'Asia/Yangon', 'DD/MM/YY') || '-' ||
    order_code
  );

-- Store checkout used to return the locally generated timestamp name instead
-- of the stored (now channel-based) order_number. Return the saved value so
-- the success screen and Telegram notification stay in sync with the receipt.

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

  select orders.order_number
  into new_order_number
  from public.orders
  where orders.id = new_order_id;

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
