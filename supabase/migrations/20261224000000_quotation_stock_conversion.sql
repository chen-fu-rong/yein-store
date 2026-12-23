-- Quotation conversion: deduct ready-made stock once, restore on cancel/delete.
--
-- Applies after 20261219090000_audit_hardening.sql.
--
-- Invariant: a quotation never deducts ready-made stock at creation. When it is
-- converted (order status completed/shipped, or quotation status converted), stock
-- is deducted exactly once. Cancelling or deleting a converted quotation restores
-- that stock exactly once. `quotation_stock_deducted` is the marker so a second
-- conversion/delete cannot deduct or restore twice.
--
-- Deliberately not handled here (separate findings): cancelling a non-quotation
-- order through set_order_status_admin still does not restore stock, and
-- delete_pos_order still hard-deletes paid quotations without a refund/credit.

alter table public.orders
  add column if not exists quotation_stock_deducted boolean not null default false;

comment on column public.orders.quotation_stock_deducted is
  'True when ready-made stock for this quotation has been deducted at conversion. Existing quotations were never deducted, so false is the correct safe default.';

-- Apply or reverse the ready-made stock deduction for one order's product lines.
-- Raises on insufficient stock so the caller's status change is rolled back.
create or replace function public._apply_quotation_stock(p_order_id uuid, p_deduct boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  item record;
  updated_count integer;
begin
  if p_deduct then
    for item in
      select oi.product_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = p_order_id
        and oi.product_id is not null
      group by oi.product_id
      order by oi.product_id
    loop
      update public.products
      set stock = stock - item.quantity
      where id = item.product_id
        and stock >= item.quantity;
      get diagnostics updated_count = row_count;
      if updated_count = 0 then
        raise exception 'INSUFFICIENT_STOCK: product % has insufficient stock for quotation conversion.', item.product_id;
      end if;
    end loop;
  else
    for item in
      select oi.product_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = p_order_id
        and oi.product_id is not null
      group by oi.product_id
      order by oi.product_id
    loop
      update public.products
      set stock = stock + item.quantity
      where id = item.product_id;
    end loop;
  end if;
end;
$$;

revoke all on function public._apply_quotation_stock(uuid, boolean) from public, anon;

-- Status changes: deduct when a quotation first reaches a terminal fulfillment
-- state, restore when a converted quotation is cancelled.
create or replace function public.set_order_status_admin(
  p_order_id uuid,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order public.orders%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  if p_status is null or p_status not in ('pending', 'printing', 'packed', 'shipped', 'completed', 'cancelled') then
    raise exception 'Invalid order status.';
  end if;

  select * into current_order
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if current_order.document_type = 'quotation' then
    if p_status in ('completed', 'shipped') and not current_order.quotation_stock_deducted then
      perform public._apply_quotation_stock(p_order_id, true);
      update public.orders
      set quotation_stock_deducted = true
      where id = p_order_id;
    elsif p_status = 'cancelled' and current_order.quotation_stock_deducted then
      perform public._apply_quotation_stock(p_order_id, false);
      update public.orders
      set quotation_stock_deducted = false
      where id = p_order_id;
    end if;
  end if;

  update public.orders
  set status = p_status
  where orders.id = p_order_id;
end;
$$;

revoke all on function public.set_order_status_admin(uuid, text) from public, anon;
grant execute on function public.set_order_status_admin(uuid, text) to authenticated;

-- Quotation status changes: 'converted' deducts once; cancel/expire restores.
-- Restricted to existing quotations so a receipt cannot be reclassified as a
-- quotation (which would bypass stock accounting).
create or replace function public.set_pos_order_quotation_status(
  p_order_id uuid,
  p_quotation_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order public.orders%rowtype;
  effective_status text;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select * into current_order
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if current_order.document_type <> 'quotation' then
    raise exception 'Only quotations can have their quotation status changed.';
  end if;

  effective_status := lower(trim(coalesce(p_quotation_status, '')));
  if effective_status not in ('draft', 'quoted', 'confirmed', 'converted', 'cancelled', 'expired') then
    raise exception 'Invalid quotation status.';
  end if;

  if current_order.quotation_stock_deducted
    and effective_status not in ('converted', 'cancelled', 'expired') then
    raise exception 'A converted quotation can only be marked converted, cancelled, or expired.';
  end if;

  if effective_status = 'converted' and not current_order.quotation_stock_deducted then
    perform public._apply_quotation_stock(p_order_id, true);
    update public.orders
    set quotation_stock_deducted = true
    where id = p_order_id;
  elsif effective_status in ('cancelled', 'expired') and current_order.quotation_stock_deducted then
    perform public._apply_quotation_stock(p_order_id, false);
    update public.orders
    set quotation_stock_deducted = false
    where id = p_order_id;
  end if;

  update public.orders
  set document_type = 'quotation',
      quotation_status = effective_status
  where id = p_order_id;

  return jsonb_build_object(
    'id', p_order_id,
    'document_type', 'quotation',
    'quotation_status', effective_status
  );
end;
$$;

revoke all on function public.set_pos_order_quotation_status(uuid, text) from public, anon;
grant execute on function public.set_pos_order_quotation_status(uuid, text) to authenticated;

-- Delete: restore stock for a converted quotation that actually deducted it,
-- in addition to the existing non-quotation restore path.
create or replace function public.delete_pos_order(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_order public.orders%rowtype;
begin
  if not public.is_admin() then
    raise exception 'Administrator access is required.';
  end if;

  select * into current_order
  from public.orders
  where orders.id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if (
      coalesce(current_order.document_type, 'receipt') <> 'quotation'
      and (
        current_order.payment_method = 'pos'
        or current_order.payment_status in ('verified', 'deposit_paid')
      )
    )
    or (
      coalesce(current_order.document_type, 'receipt') = 'quotation'
      and current_order.quotation_stock_deducted
    )
  then
    update public.products
    set stock = stock + restored.quantity
    from (
      select oi.product_id, sum(oi.quantity)::integer as quantity
      from public.order_items oi
      where oi.order_id = p_order_id
        and oi.product_id is not null
      group by oi.product_id
    ) as restored
    where public.products.id = restored.product_id;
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