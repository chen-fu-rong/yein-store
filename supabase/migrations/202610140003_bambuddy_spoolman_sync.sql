create sequence public.order_code_seq start with 1001;

alter table public.orders
  add column order_code text,
  add column actual_cost numeric not null default 0,
  add column net_profit numeric not null default 0,
  add column pos_archived_at timestamptz;

update public.orders
set order_code = 'ORD-' || nextval('public.order_code_seq')
where order_code is null;

alter table public.orders
  alter column order_code set default ('ORD-' || nextval('public.order_code_seq')),
  alter column order_code set not null,
  add constraint orders_order_code_unique unique (order_code);

alter function public.create_pos_order(text, text, numeric, numeric, jsonb)
  rename to create_pos_order_legacy;

revoke all on function public.create_pos_order_legacy(text, text, numeric, numeric, jsonb)
  from public, anon, authenticated;

create function public.create_pos_order(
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
  result jsonb;
  new_order_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = (select auth.uid())
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  result := public.create_pos_order_legacy(
    p_customer_name,
    p_customer_phone,
    p_subtotal,
    p_discount,
    p_items
  );
  new_order_id := (result->>'id')::uuid;

  return result || jsonb_build_object(
    'order_code',
    (select orders.order_code from public.orders where orders.id = new_order_id)
  );
end;
$$;

revoke all on function public.create_pos_order(text, text, numeric, numeric, jsonb)
  from public, anon;
grant execute on function public.create_pos_order(text, text, numeric, numeric, jsonb)
  to authenticated;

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
  where orders.payment_status in ('pending', 'verified', 'rejected')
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

create function public.archive_pos_order(p_order_id uuid)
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
    and status in ('completed', 'shipped')
    and exists (
      select 1 from public.order_items
      where order_items.order_id = p_order_id
        and order_items.product_id is null
    );

  if not found then
    raise exception 'Completed custom print order not found.';
  end if;
end;
$$;

revoke all on function public.archive_pos_order(uuid) from public, anon;
grant execute on function public.archive_pos_order(uuid) to authenticated;

create table public.print_runs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references public.orders(id) on delete set null,
  bambuddy_archive_id bigint not null,
  bambuddy_run_id bigint not null default 0,
  filename text not null,
  status text not null check (status in ('printing', 'completed', 'failed', 'cancelled')),
  actual_grams numeric not null default 0,
  filament_cost numeric not null default 0,
  power_wear_cost numeric not null default 0,
  duration_sec integer not null default 0,
  synced_via text not null default 'webhook' check (synced_via in ('webhook', 'sidecar', 'manual')),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_internal boolean not null default false,
  constraint print_runs_archive_run_key unique (bambuddy_archive_id, bambuddy_run_id)
);

create function public.link_pos_print_run_to_order(p_print_run_id uuid, p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  run_status text;
  order_total numeric;
  actual_cost_total numeric;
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

  select orders.total
  into order_total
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
  into actual_cost_total
  from public.print_runs
  where print_runs.order_id = p_order_id;

  update public.orders
  set actual_cost = actual_cost_total,
      net_profit = order_total - actual_cost_total,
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

create index print_runs_order_id_idx on public.print_runs(order_id);
create index print_runs_unlinked_created_idx on public.print_runs(created_at desc)
  where order_id is null and is_internal = false;

alter table public.print_runs enable row level security;
grant select, update on public.print_runs to authenticated;

create policy print_runs_admin_read
  on public.print_runs
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

create policy print_runs_admin_update
  on public.print_runs
  for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'print_runs'
  ) then
    alter publication supabase_realtime add table public.print_runs;
  end if;
end;
$$;

create table public.filament_stock_cache (
  spoolman_id integer primary key,
  vendor text,
  material text not null,
  name text not null,
  color_hex text not null default '#CBD5E1',
  initial_weight_grams numeric not null,
  remaining_grams numeric not null,
  price_mmk numeric not null default 0,
  cost_per_gram numeric generated always as (
    case when initial_weight_grams > 0 then price_mmk / initial_weight_grams else 0 end
  ) stored,
  is_low_stock boolean not null default false,
  updated_at timestamptz not null default now()
);

alter table public.filament_stock_cache enable row level security;
grant select on public.filament_stock_cache to anon, authenticated;
grant insert, update, delete on public.filament_stock_cache to authenticated;

create policy filament_stock_cache_public_read
  on public.filament_stock_cache
  for select
  to anon, authenticated
  using (true);

create policy filament_stock_cache_admin_write
  on public.filament_stock_cache
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );

create table public.sync_health (
  source text primary key,
  last_synced_at timestamptz not null default now(),
  last_archive_time timestamptz,
  printer_online boolean not null default false,
  details jsonb
);

alter table public.sync_health enable row level security;
grant select on public.sync_health to authenticated;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'sync_health'
  ) then
    alter publication supabase_realtime add table public.sync_health;
  end if;
end;
$$;

create policy sync_health_admin_read
  on public.sync_health
  for select
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = (select auth.uid())
        and profiles.role = 'admin'
    )
  );
