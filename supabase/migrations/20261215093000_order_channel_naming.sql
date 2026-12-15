-- Unified order naming:
--   YEIN-<channel code (max 3 letters)>-<standard order code, e.g. ORD-1015>
-- Channel codes: website=WEB, tiktok=TT, telegram=TG, viber=VB,
-- messenger=MSG, walk_in=WLK.
--
-- The short order_code (ORD-####) stays unchanged so slicer filenames and
-- Bambuddy auto-linking continue to work exactly as before.

create or replace function public.order_channel_code(p_order_source text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_order_source
    when 'viber' then 'VB'
    when 'tiktok' then 'TT'
    when 'telegram' then 'TG'
    when 'messenger' then 'MSG'
    when 'website' then 'WEB'
    when 'walk_in' then 'WLK'
    else 'GEN'
  end;
$$;

create or replace function public.apply_order_channel_naming()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.order_code is not null and new.order_source is not null then
    new.order_number := 'YEIN-' || public.order_channel_code(new.order_source) || '-' || new.order_code;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_channel_naming on public.orders;
create trigger orders_channel_naming
  before insert or update of order_source, order_code on public.orders
  for each row execute function public.apply_order_channel_naming();

-- Backfill existing orders so every record follows the same convention.
update public.orders
set order_number = 'YEIN-' || public.order_channel_code(order_source) || '-' || order_code
where order_code is not null
  and order_number is distinct from (
    'YEIN-' || public.order_channel_code(order_source) || '-' || order_code
  );
