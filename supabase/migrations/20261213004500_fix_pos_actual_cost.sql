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
  p_production_cost numeric default 0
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
  effective_paid := coalesce(p_paid_amount, net_total);
  effective_extra_cost := coalesce(p_extra_cost, 0);
  effective_production_cost := coalesce(p_production_cost, 0);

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
      actual_cost = effective_extra_cost + effective_production_cost,
      net_profit = net_total - (effective_extra_cost + effective_production_cost),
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
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric
) from public, anon;
grant execute on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text, numeric
) to authenticated;

-- Keep older 11-arg signature working (delegates with production cost 0).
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
  p_document_type text default 'receipt'
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.create_pos_order(
    p_customer_name,
    p_customer_phone,
    p_subtotal,
    p_discount,
    p_items,
    p_paid_amount,
    p_extra_cost,
    p_order_source,
    p_customer_address,
    p_customer_handle,
    p_document_type,
    0
  );
$$;

revoke all on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text
) from public, anon;
grant execute on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text, text
) to authenticated;

-- Link print run: include manual extra_cost (do not wipe it out).
create or replace function public.link_pos_print_run_to_order(p_print_run_id uuid, p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_status text;
  order_total numeric;
  extra_cost numeric;
  run_cost numeric;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  select print_runs.status
  into run_status
  from public.print_runs
  where print_runs.id = p_print_run_id
    and (print_runs.order_id is null or print_runs.order_id = p_order_id)
  for update;
  if not found then
    raise exception 'Unlinked print run not found.';
  end if;

  select orders.total, coalesce(orders.extra_cost, 0)
  into order_total, extra_cost
  from public.orders
  where orders.id = p_order_id
    and exists (
      select 1
      from public.order_items
      where order_items.order_id = orders.id
        and order_items.product_id is null
    )
  for update;
  if not found then
    raise exception 'Custom print order not found.';
  end if;

  update public.print_runs
  set order_id = p_order_id,
      updated_at = now()
  where id = p_print_run_id;

  select coalesce(sum(print_runs.filament_cost + print_runs.power_wear_cost), 0)
  into run_cost
  from public.print_runs
  where print_runs.order_id = p_order_id;

  update public.orders
  set actual_cost = run_cost + extra_cost,
      net_profit = order_total - (run_cost + extra_cost),
      status = case
        when run_status = 'completed' then 'completed'
        when run_status = 'printing' and status = 'pending' then 'printing'
        else status
      end
  where id = p_order_id;
end;
$$;

revoke all on function public.link_pos_print_run_to_order(uuid, uuid) from public, anon;
grant execute on function public.link_pos_print_run_to_order(uuid, uuid) to authenticated;

-- Allow editing actual cost from POS/P&L.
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

-- Backward-compatible 8-arg wrapper.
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
language sql
security definer
set search_path = ''
as $$
  select public.update_pos_order_details(
    p_order_id, p_customer_name, p_customer_phone, p_customer_address,
    p_customer_handle, p_order_source, p_discount, p_paid_amount, null
  );
$$;

revoke all on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric
) from public, anon;
grant execute on function public.update_pos_order_details(
  uuid, text, text, text, text, text, numeric, numeric
) to authenticated;

-- Best-effort backfill: if actual_cost is zero but extra_cost exists, treat extra_cost as recorded cost.
update public.orders
set actual_cost = extra_cost,
    net_profit = total - extra_cost
where coalesce(actual_cost, 0) = 0
  and coalesce(extra_cost, 0) > 0;
