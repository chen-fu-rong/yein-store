-- Fix linking a Bambuddy print run to a custom POS order.

create or replace function public.link_pos_print_run_to_order(p_print_run_id uuid, p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_run_status text;
  v_order_total numeric;
  v_order_extra_cost numeric;
  v_run_cost numeric;
begin
  if auth.uid() is null or not exists (
    select 1
    from public.profiles
    where profiles.id = auth.uid()
      and profiles.role = 'admin'
  ) then
    raise exception 'Administrator access is required.';
  end if;

  select print_runs.status
  into v_run_status
  from public.print_runs
  where print_runs.id = p_print_run_id
    and (print_runs.order_id is null or print_runs.order_id = p_order_id)
  for update;
  if not found then
    raise exception 'Unlinked print run not found.';
  end if;

  select orders.total, coalesce(orders.extra_cost, 0)
  into v_order_total, v_order_extra_cost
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
  into v_run_cost
  from public.print_runs
  where print_runs.order_id = p_order_id;

  update public.orders
  set actual_cost = v_run_cost + v_order_extra_cost,
      net_profit = v_order_total - (v_run_cost + v_order_extra_cost),
      status = case
        when v_run_status = 'completed' then 'completed'
        when v_run_status = 'printing' and status = 'pending' then 'printing'
        else status
      end
  where id = p_order_id;
end;
$$;

revoke all on function public.link_pos_print_run_to_order(uuid, uuid) from public, anon;
grant execute on function public.link_pos_print_run_to_order(uuid, uuid) to authenticated;
