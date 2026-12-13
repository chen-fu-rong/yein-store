drop function if exists public.record_order_payment(uuid, numeric);
drop function if exists public.record_order_payment(uuid, numeric, text, timestamptz);

create function public.record_order_payment(
  p_order_id uuid,
  p_additional_payment numeric,
  p_note text default null,
  p_recorded_at timestamptz default null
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
  effective_note text;
  effective_recorded_at timestamptz;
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

  effective_note := nullif(trim(coalesce(p_note, '')), '');
  effective_recorded_at := coalesce(p_recorded_at, now());

  update public.orders
  set paid_amount = new_paid,
      payment_status = new_payment_status
  where id = p_order_id;

  insert into public.order_payments (
    order_id,
    amount,
    payment_type,
    note,
    recorded_at,
    recorded_by
  ) values (
    p_order_id,
    p_additional_payment,
    case when new_paid >= order_total then 'balance' else 'deposit' end,
    coalesce(effective_note, 'Payment recorded from POS'),
    effective_recorded_at,
    auth.uid()
  );

  return jsonb_build_object(
    'paid_amount', new_paid,
    'balance_due', greatest(order_total - new_paid, 0),
    'payment_status', new_payment_status
  );
end;
$$;

revoke all on function public.record_order_payment(uuid, numeric, text, timestamptz) from public, anon;
grant execute on function public.record_order_payment(uuid, numeric, text, timestamptz) to authenticated;
