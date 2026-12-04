create table public.studio_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default (now() at time zone 'Asia/Yangon')::date,
  category text not null check (category in (
    'packaging',
    'spare_parts',
    'accessories',
    'marketing',
    'utilities',
    'delivery',
    'equipment',
    'filament_stock',
    'other'
  )),
  title text not null,
  amount_mmk numeric not null check (amount_mmk >= 0),
  vendor text,
  notes text,
  include_in_pnl boolean not null default true,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index studio_expenses_expense_date_idx
  on public.studio_expenses (expense_date desc);

create or replace function public.set_studio_expense_pnl_inclusion()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.category = 'filament_stock' then
    new.include_in_pnl := false;
  end if;
  return new;
end;
$$;

create trigger studio_expenses_set_pnl_inclusion
before insert or update of category, include_in_pnl
on public.studio_expenses
for each row
execute function public.set_studio_expense_pnl_inclusion();

alter table public.studio_expenses enable row level security;

grant select, insert, update, delete on public.studio_expenses to authenticated;

create policy studio_expenses_admin_select
  on public.studio_expenses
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

create policy studio_expenses_admin_insert
  on public.studio_expenses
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

create policy studio_expenses_admin_update
  on public.studio_expenses
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

create policy studio_expenses_admin_delete
  on public.studio_expenses
  for delete
  to authenticated
  using (
    exists (
      select 1
      from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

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
