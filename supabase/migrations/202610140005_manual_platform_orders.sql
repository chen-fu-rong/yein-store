  alter table public.orders
    add column order_source text not null default 'website'
      constraint orders_order_source_check
      check (order_source in ('website', 'tiktok', 'telegram', 'viber', 'messenger', 'walk_in')),
    add column customer_handle text;

  update public.orders
  set order_source = 'walk_in'
  where payment_method = 'pos'
    and order_source = 'website';

  alter table public.order_items
    add column needs_3d_printing boolean not null default false;

  update public.order_items
  set needs_3d_printing = true
  where product_id is null
    and exists (
      select 1
      from public.orders
      where orders.id = order_items.order_id
        and orders.payment_method = 'pos'
    );

  create or replace function public.create_pos_order_legacy(
    p_customer_name text,
    p_customer_phone text,
    p_subtotal numeric,
    p_discount numeric,
    p_items jsonb
  )
  returns jsonb
  language plpgsql
  security definer
  set search_path = ''
  as $$
  declare
    item record;
    product_name text;
    product_price numeric;
    product_stock integer;
    calculated_subtotal numeric := 0;
    new_order_id uuid;
    new_order_number text;
  begin
    if auth.uid() is null or not exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    ) then
      raise exception 'Administrator access is required.';
    end if;

    if nullif(trim(p_customer_name), '') is null
      or p_subtotal is null
      or p_subtotal < 0
      or p_discount is null
      or p_discount < 0 then
      raise exception 'Provide a customer name and valid subtotal and discount.';
    end if;
    if jsonb_typeof(p_items) is distinct from 'array' then
      raise exception 'Order items must be an array.';
    end if;
    if jsonb_array_length(p_items) < 1 or jsonb_array_length(p_items) > 100 then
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

    for item in
      select (value->>'product_id')::uuid as product_id,
        sum((value->>'quantity')::bigint) as quantity
      from jsonb_array_elements(p_items) as requested(value)
      where jsonb_typeof(value->'product_id') = 'string'
      group by (value->>'product_id')::uuid
      order by (value->>'product_id')::uuid
    loop
      select products.name, products.price, products.stock
      into product_name, product_price, product_stock
      from public.products
      where products.id = item.product_id
      for update;

      if not found then
        raise exception 'One or more products are no longer available.';
      end if;
      if product_stock < item.quantity then
        raise exception 'INSUFFICIENT_STOCK: product % has insufficient stock.', item.product_id;
      end if;
      if exists (
        select 1
        from jsonb_array_elements(p_items) as requested(value)
        where (value->>'product_id')::uuid = item.product_id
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
    where jsonb_typeof(value->'product_id') = 'null';

    if p_subtotal <> calculated_subtotal then
      raise exception 'Order subtotal does not match its item prices.';
    end if;
    if p_discount > calculated_subtotal then
      raise exception 'Discount cannot exceed the order subtotal.';
    end if;

    new_order_id := gen_random_uuid();
    new_order_number := 'YEIN-POS-' ||
      to_char(clock_timestamp() at time zone 'UTC', 'YYYYMMDD-HH24MISS-MS') ||
      '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));

    insert into public.orders (
      id,
      user_id,
      order_number,
      status,
      payment_method,
      payment_status,
      subtotal,
      discount_amount,
      shipping_fee,
      total,
      payment_slip_url,
      customer_name,
      customer_phone,
      customer_address
    ) values (
      new_order_id,
      auth.uid(),
      new_order_number,
      'pending',
      'pos',
      'verified',
      calculated_subtotal,
      p_discount,
      0,
      calculated_subtotal - p_discount,
      null,
      trim(p_customer_name),
      nullif(trim(p_customer_phone), ''),
      null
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

        update public.products
        set stock = stock - (item.value->>'quantity')::integer
        where id = (item.value->>'product_id')::uuid;
      else
        product_name := trim(item.value->>'name');
        product_price := (item.value->>'unit_price')::numeric;
      end if;

      insert into public.order_items (
        order_id, product_id, name, quantity, unit_price, needs_3d_printing
      )
      values (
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

    return jsonb_build_object(
      'id', new_order_id,
      'order_number', new_order_number
    );
  end;
  $$;

  drop function public.create_pos_order(
    text, text, numeric, numeric, jsonb, numeric, numeric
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
    p_customer_handle text default null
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
    if p_order_source is null or p_order_source not in (
      'tiktok', 'telegram', 'viber', 'messenger', 'walk_in', 'website'
    ) then
      raise exception 'Invalid order source.';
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
        customer_handle = nullif(trim(p_customer_handle), '')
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
    text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text
  ) from public, anon;
  grant execute on function public.create_pos_order(
    text, text, numeric, numeric, jsonb, numeric, numeric, text, text, text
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
        'customer_handle', orders.customer_handle,
        'order_source', orders.order_source,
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
      'created_at', orders.created_at,
      'customer_name', coalesce(orders.customer_name, ''),
      'customer_phone', coalesce(orders.customer_phone, ''),
      'customer_address', coalesce(orders.customer_address, ''),
      'payment_status', orders.payment_status,
      'status', orders.status,
      'payment_method', orders.payment_method,
      'payment_slip_url', coalesce(orders.payment_slip_url, ''),
      'order_source', orders.order_source,
      'discount_amount', orders.discount_amount,
      'paid_amount', orders.paid_amount,
      'balance_due', orders.balance_due,
      'total', orders.total,
      'order_items', coalesce((
        select jsonb_agg(
          jsonb_build_object(
            'name', order_items.name,
            'quantity', order_items.quantity,
            'unit_price', order_items.unit_price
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
      'recent_orders', recent_orders.orders,
      'by_source', by_source.sources
    )
    into summary
    from order_totals
    cross join run_totals
    cross join recent_orders
    cross join by_source;

    return summary;
  end;
  $$;

  revoke all on function public.get_studio_pnl_summary(integer) from public, anon;
  grant execute on function public.get_studio_pnl_summary(integer) to authenticated;
