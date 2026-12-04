alter table public.orders
  add column extra_cost numeric not null default 0
    constraint orders_extra_cost_nonnegative check (extra_cost >= 0),
  add column paid_amount numeric not null default 0
    constraint orders_paid_amount_nonnegative check (paid_amount >= 0),
  add column balance_due numeric generated always as (greatest(total - paid_amount, 0)) stored;

update public.orders
set paid_amount = total
where payment_status = 'verified'
  and paid_amount = 0;

do $$
declare
  payment_constraint record;
begin
  for payment_constraint in
    select constraints.conname
    from pg_constraint as constraints
    where constraints.conrelid = 'public.orders'::regclass
      and constraints.contype = 'c'
      and pg_get_constraintdef(constraints.oid) ilike '%payment_status%'
  loop
    execute format(
      'alter table public.orders drop constraint %I',
      payment_constraint.conname
    );
  end loop;
end;
$$;

alter table public.orders
  add constraint orders_payment_status_check
  check (payment_status in ('pending', 'verified', 'rejected', 'deposit_paid'));

drop function public.create_pos_order(text, text, numeric, numeric, jsonb);

create function public.create_pos_order(
  p_customer_name text,
  p_customer_phone text,
  p_subtotal numeric,
  p_discount numeric,
  p_items jsonb,
  p_paid_amount numeric default null,
  p_extra_cost numeric default 0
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
      net_profit = net_total - effective_extra_cost
  where id = new_order_id;

  return result || jsonb_build_object(
    'order_code',
    (select orders.order_code from public.orders where orders.id = new_order_id),
    'paid_amount',
    effective_paid,
    'balance_due',
    greatest(net_total - effective_paid, 0)
  );
end;
$$;

revoke all on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric
) from public, anon;
grant execute on function public.create_pos_order(
  text, text, numeric, numeric, jsonb, numeric, numeric
) to authenticated;

create function public.record_order_payment(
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

  return jsonb_build_object(
    'paid_amount', new_paid,
    'balance_due', greatest(order_total - new_paid, 0),
    'payment_status', new_payment_status
  );
end;
$$;

revoke all on function public.record_order_payment(uuid, numeric) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric) to authenticated;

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
          'product_id', order_items.product_id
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
        and order_items.product_id is null
    );

  return board;
end;
$$;

revoke all on function public.get_pos_order_board() from public, anon;
grant execute on function public.get_pos_order_board() to authenticated;

create or replace function public.advance_pos_order_status(
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  select orders.status
  into current_status
  from public.orders
  where orders.id = p_order_id
    and orders.payment_status in ('verified', 'deposit_paid')
  for update;

  if not found then
    raise exception 'Paid or deposit-paid order not found.';
  end if;

  if not exists (
    select 1
    from public.order_items
    where order_items.order_id = p_order_id
      and order_items.product_id is null
  ) then
    raise exception 'Only custom print orders can enter the production workflow.';
  end if;

  if not (
    (current_status = 'pending' and p_status = 'printing')
    or (current_status = 'printing' and p_status = 'completed')
  ) then
    raise exception 'Invalid order status transition.';
  end if;

  update public.orders
  set status = p_status
  where id = p_order_id;
end;
$$;

revoke all on function public.advance_pos_order_status(uuid, text) from public, anon;
grant execute on function public.advance_pos_order_status(uuid, text) to authenticated;

create function public.get_studio_pnl_summary(p_days integer default 30)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  period_start timestamptz;
  summary jsonb;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  if p_days is not null and p_days not in (1, 30) then
    raise exception 'Period must be 1 day, 30 days, or null for all time.';
  end if;

  if p_days = 1 then
    period_start := (
      date_trunc('day', now() at time zone 'Asia/Yangon')
      at time zone 'Asia/Yangon'
    );
  elsif p_days = 30 then
    period_start := now() - interval '30 days';
  end if;

  with eligible_orders as (
    select orders.*
    from public.orders
    where (period_start is null or orders.created_at >= period_start)
      and orders.status <> 'cancelled'
      and orders.payment_status <> 'rejected'
  ),
  order_totals as (
    select
      coalesce(sum(eligible_orders.total), 0) as total_revenue,
      coalesce(sum(eligible_orders.paid_amount), 0) as total_collected,
      coalesce(sum(eligible_orders.extra_cost), 0) as total_extra_cost,
      coalesce(sum(eligible_orders.balance_due) filter (
        where eligible_orders.status not in ('completed', 'cancelled', 'shipped')
      ), 0) as total_outstanding,
      count(*)::integer as order_count
    from eligible_orders
  ),
  run_totals as (
    select
      coalesce(sum(print_runs.filament_cost), 0) as total_filament_cost,
      coalesce(sum(print_runs.power_wear_cost), 0) as total_power_wear_cost,
      coalesce(sum(print_runs.filament_cost + print_runs.power_wear_cost) filter (
        where print_runs.status in ('failed', 'cancelled')
      ), 0) as total_failed_waste,
      count(*) filter (where print_runs.status = 'completed')::integer as completed_runs,
      count(*) filter (where print_runs.status in ('failed', 'cancelled'))::integer as failed_runs
    from public.print_runs
    where period_start is null or print_runs.created_at >= period_start
  ),
  recent_orders as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'order_code', eligible_orders.order_code,
        'customer_name', coalesce(eligible_orders.customer_name, ''),
        'total', eligible_orders.total,
        'paid_amount', eligible_orders.paid_amount,
        'balance_due', eligible_orders.balance_due,
        'actual_cost', eligible_orders.actual_cost,
        'net_profit', eligible_orders.net_profit,
        'status', eligible_orders.status,
        'created_at', eligible_orders.created_at
      ) order by eligible_orders.created_at desc
    ), '[]'::jsonb) as orders
    from (
      select eligible_orders.*
      from eligible_orders
      order by eligible_orders.created_at desc
      limit 15
    ) as eligible_orders
  )
  select jsonb_build_object(
    'total_revenue', order_totals.total_revenue,
    'total_collected', order_totals.total_collected,
    'total_outstanding', order_totals.total_outstanding,
    'total_filament_cost', run_totals.total_filament_cost,
    'total_power_wear_cost', run_totals.total_power_wear_cost,
    'total_extra_cost', order_totals.total_extra_cost,
    'total_failed_waste', run_totals.total_failed_waste,
    'net_profit', order_totals.total_revenue - (
      run_totals.total_filament_cost +
      run_totals.total_power_wear_cost +
      order_totals.total_extra_cost
    ),
    'order_count', order_totals.order_count,
    'completed_runs', run_totals.completed_runs,
    'failed_runs', run_totals.failed_runs,
    'recent_orders', recent_orders.orders
  )
  into summary
  from order_totals
  cross join run_totals
  cross join recent_orders;

  return summary;
end;
$$;

revoke all on function public.get_studio_pnl_summary(integer) from public, anon;
grant execute on function public.get_studio_pnl_summary(integer) to authenticated;
