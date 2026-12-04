create or replace function public.verify_store_order_payment_by_id(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_status text;
  order_total numeric;
  item record;
  product_stock integer;
  updated_count integer;
begin
  select orders.payment_status, orders.total
  into current_status, order_total
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;
  if current_status = 'verified' then
    return;
  end if;
  if current_status <> 'pending' then
    raise exception 'Only pending payments can be verified.';
  end if;

  for item in
    select order_items.product_id, sum(order_items.quantity)::bigint as quantity
    from public.order_items
    where order_items.order_id = p_order_id
      and order_items.product_id is not null
    group by order_items.product_id
    order by order_items.product_id
  loop
    select products.stock
    into product_stock
    from public.products
    where products.id = item.product_id
    for update;

    if not found then
      raise exception 'PRODUCT_NOT_FOUND: product % is unavailable.', item.product_id;
    end if;
    if product_stock < item.quantity then
      raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.',
        item.product_id;
    end if;

    update public.products
    set stock = stock - item.quantity
    where products.id = item.product_id
      and products.stock >= item.quantity;

    get diagnostics updated_count = row_count;
    if updated_count = 0 then
      raise exception 'INSUFFICIENT_STOCK: product % is unavailable or has insufficient stock.',
        item.product_id;
    end if;
  end loop;

  update public.orders
  set payment_status = 'verified',
      paid_amount = order_total
  where orders.id = p_order_id;
end;
$$;

revoke all on function public.verify_store_order_payment_by_id(uuid)
  from public, anon, authenticated;
grant execute on function public.verify_store_order_payment_by_id(uuid)
  to service_role;
