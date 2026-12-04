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

create or replace function public.delete_pos_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order record;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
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

  if current_order.payment_method = 'pos'
    or current_order.payment_status in ('verified', 'deposit_paid') then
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

create or replace function public.delete_print_run(p_run_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  linked_order_id uuid;
  run_cost numeric;
  extra_cost numeric;
  order_total numeric;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  select print_runs.order_id
  into linked_order_id
  from public.print_runs
  where print_runs.id = p_run_id
  for update;

  if not found then
    raise exception 'Print run not found.';
  end if;

  delete from public.print_runs
  where print_runs.id = p_run_id;

  if linked_order_id is not null then
    select orders.total, coalesce(orders.extra_cost, 0)
    into order_total, extra_cost
    from public.orders
    where orders.id = linked_order_id
    for update;

    if found then
      select coalesce(sum(print_runs.filament_cost + print_runs.power_wear_cost), 0)
      into run_cost
      from public.print_runs
      where print_runs.order_id = linked_order_id;

      update public.orders
      set actual_cost = run_cost + extra_cost,
          net_profit = order_total - (run_cost + extra_cost)
      where id = linked_order_id;
    end if;
  end if;
end;
$$;

revoke all on function public.delete_print_run(uuid) from public, anon;
grant execute on function public.delete_print_run(uuid) to authenticated;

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

create or replace function public.get_studio_pnl_summary(p_days integer default 30)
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
  expense_totals as (
    select
      coalesce(sum(studio_expenses.amount_mmk) filter (
        where studio_expenses.include_in_pnl
      ), 0) as total_operating_expenses,
      coalesce(sum(studio_expenses.amount_mmk) filter (
        where not studio_expenses.include_in_pnl
      ), 0) as total_stock_purchases
    from public.studio_expenses
    where period_start is null
      or studio_expenses.expense_date >= (
        period_start at time zone 'Asia/Yangon'
      )::date
  ),
  expense_categories as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'category', category_totals.category,
        'total_mmk', category_totals.total_mmk,
        'count', category_totals.expense_count
      ) order by category_totals.category
    ), '[]'::jsonb) as categories
    from (
      select
        studio_expenses.category,
        coalesce(sum(studio_expenses.amount_mmk), 0) as total_mmk,
        count(*)::integer as expense_count
      from public.studio_expenses
      where studio_expenses.include_in_pnl
        and (
          period_start is null
          or studio_expenses.expense_date >= (
            period_start at time zone 'Asia/Yangon'
          )::date
        )
      group by studio_expenses.category
    ) as category_totals
  ),
  recent_orders as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'id', eligible_orders.id,
        'order_code', eligible_orders.order_code,
        'customer_name', coalesce(eligible_orders.customer_name, ''),
        'customer_phone', coalesce(eligible_orders.customer_phone, ''),
        'customer_address', coalesce(eligible_orders.customer_address, ''),
        'customer_handle', coalesce(eligible_orders.customer_handle, ''),
        'order_source', eligible_orders.order_source,
        'subtotal', eligible_orders.subtotal,
        'discount_amount', eligible_orders.discount_amount,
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
  ),
  by_source as (
    select coalesce(jsonb_agg(
      jsonb_build_object(
        'source', source_totals.order_source,
        'order_count', source_totals.order_count,
        'revenue', source_totals.revenue,
        'net_profit', source_totals.net_profit
      ) order by source_totals.order_source
    ), '[]'::jsonb) as sources
    from (
      select
        eligible_orders.order_source,
        count(*)::integer as order_count,
        coalesce(sum(eligible_orders.total), 0) as revenue,
        coalesce(sum(eligible_orders.net_profit), 0) as net_profit
      from eligible_orders
      group by eligible_orders.order_source
    ) as source_totals
  ),
  profit_totals as (
    select
      order_totals.total_revenue - (
        run_totals.total_filament_cost +
        run_totals.total_power_wear_cost +
        order_totals.total_extra_cost
      ) as gross_profit
    from order_totals
    cross join run_totals
  )
  select jsonb_build_object(
    'total_revenue', order_totals.total_revenue,
    'total_collected', order_totals.total_collected,
    'total_outstanding', order_totals.total_outstanding,
    'total_filament_cost', run_totals.total_filament_cost,
    'total_power_wear_cost', run_totals.total_power_wear_cost,
    'total_extra_cost', order_totals.total_extra_cost,
    'total_failed_waste', run_totals.total_failed_waste,
    'total_operating_expenses', expense_totals.total_operating_expenses,
    'total_stock_purchases', expense_totals.total_stock_purchases,
    'gross_profit', profit_totals.gross_profit,
    'net_profit', profit_totals.gross_profit - expense_totals.total_operating_expenses,
    'order_count', order_totals.order_count,
    'completed_runs', run_totals.completed_runs,
    'failed_runs', run_totals.failed_runs,
    'recent_orders', recent_orders.orders,
    'by_source', by_source.sources,
    'expenses_by_category', expense_categories.categories
  )
  into summary
  from order_totals
  cross join run_totals
  cross join expense_totals
  cross join profit_totals
  cross join expense_categories
  cross join recent_orders
  cross join by_source;

  return summary;
end;
$$;

revoke all on function public.get_studio_pnl_summary(integer) from public, anon;
grant execute on function public.get_studio_pnl_summary(integer) to authenticated;
