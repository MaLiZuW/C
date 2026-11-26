begin;

drop function if exists public.create_order(uuid, text, text, text, numeric, date);

create or replace function public.create_order(
  target_workspace_id uuid,
  order_title text,
  client_name text,
  order_number text,
  order_amount numeric,
  order_due_date date,
  order_client_email text
)
returns table (order_id uuid, client_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  target_client_id uuid;
  new_order_id uuid;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  if nullif(trim(order_title), '') is null
    or nullif(trim(client_name), '') is null
    or nullif(trim(order_number), '') is null then
    raise exception 'Order title, client name, and order number are required';
  end if;
  if order_amount is null or order_amount < 0 then
    raise exception 'Order amount must be zero or greater';
  end if;

  insert into public.clients as existing_client (workspace_id, name, email)
  values (target_workspace_id, trim(client_name), nullif(trim(order_client_email), ''))
  on conflict (workspace_id, (lower(name))) do update
    set email = coalesce(nullif(trim(excluded.email), ''), existing_client.email)
  returning id into target_client_id;

  insert into public.orders (
    workspace_id, client_id, client_name, client_email, order_number, title,
    amount, total_amount, currency, due_date, delivery_deadline, created_by
  ) values (
    target_workspace_id, target_client_id, trim(client_name),
    nullif(trim(order_client_email), ''), trim(order_number), trim(order_title),
    order_amount, order_amount, 'EUR', order_due_date, order_due_date, (select auth.uid())
  )
  returning id into new_order_id;

  return query select new_order_id, target_client_id;
end;
$$;

revoke all on function public.create_order(uuid, text, text, text, numeric, date, text) from public;
grant execute on function public.create_order(uuid, text, text, text, numeric, date, text) to authenticated;

commit;
