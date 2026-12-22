-- Follow-up to 20261219090000_audit_hardening.sql.
--
-- Live verification after the hardening migration found that anonymous REST
-- requests could still read public.orders and public.order_items (customer
-- names, phones, and order lines), while public.profiles was correctly locked
-- down. That means either row level security was not active on those two
-- tables or legacy permissive policies from the Supabase dashboard were still
-- present alongside the admin/customer policies.
--
-- This migration re-asserts RLS and removes every non-managed policy on the
-- three customer-data tables so only the policies created by
-- 20261219090000_audit_hardening.sql remain:
--   orders_admin_all, orders_customer_select,
--   order_items_admin_all, order_items_customer_select,
--   profiles_self_select, profiles_admin_all.
--
-- Apply in the Supabase SQL Editor AFTER 20261215093000 and 20261219090000.

alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.profiles enable row level security;

do $$
declare
  drop_sql text;
begin
  select string_agg(
    -- Grammar is: drop policy <policyname> on <schema>.<table>.
    format('drop policy if exists %I on %I.%I;', policyname, schemaname, tablename),
    ' '
  )
  into drop_sql
  from pg_policies
  where schemaname = 'public'
    and tablename in ('orders', 'order_items', 'profiles')
    and policyname not in (
      'orders_admin_all',
      'orders_customer_select',
      'order_items_admin_all',
      'order_items_customer_select',
      'profiles_self_select',
      'profiles_admin_all'
    );

  if drop_sql is not null then
    execute drop_sql;
  end if;
end;
$$;

-- Post-apply check (run manually in the SQL Editor; expect only the six
-- policies listed above, all for role `authenticated`, and no `anon` policy):
--
-- select tablename, policyname, roles, cmd
-- from pg_policies
-- where schemaname = 'public'
--   and tablename in ('orders', 'order_items', 'profiles')
-- order by tablename, policyname;
--
-- Anonymous REST checks (run from the browser console or curl with the anon
-- key) should return an empty array `[]` or a permission error:
--   /rest/v1/orders?select=id&limit=1
--   /rest/v1/order_items?select=id&limit=1
--   /rest/v1/profiles?select=id&limit=1
