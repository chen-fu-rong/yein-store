do $$
declare
  status_constraint record;
begin
  for status_constraint in
    select constraints.conname
    from pg_constraint as constraints
    where constraints.conrelid = 'public.orders'::regclass
      and constraints.contype = 'c'
      and pg_get_constraintdef(constraints.oid) ilike '%status%'
      and pg_get_constraintdef(constraints.oid) not ilike '%payment_status%'
  loop
    execute format(
      'alter table public.orders drop constraint %I',
      status_constraint.conname
    );
  end loop;
end;
$$;

alter table public.orders
  add constraint orders_status_check
  check (status in ('pending', 'printing', 'packed', 'shipped', 'completed', 'cancelled'));

create or replace function public.set_order_status_admin(
  p_order_id uuid,
  p_status text
)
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

  if p_status is null or p_status not in ('pending', 'printing', 'packed', 'shipped', 'completed', 'cancelled') then
    raise exception 'Invalid order status.';
  end if;

  update public.orders
  set status = p_status
  where orders.id = p_order_id;

  if not found then
    raise exception 'Order not found.';
  end if;
end;
$$;

revoke all on function public.set_order_status_admin(uuid, text)
  from public, anon;
grant execute on function public.set_order_status_admin(uuid, text)
  to authenticated;
