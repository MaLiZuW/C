begin;

alter table public.orders
  add column if not exists client_name text,
  add column if not exists client_email text,
  add column if not exists total_amount numeric(10,2) not null default 0,
  add column if not exists delivery_deadline date,
  add column if not exists supplier_name text,
  add column if not exists internal_notes text;

update public.orders o
set client_name = coalesce(nullif(o.client_name, ''), c.name, 'Neznámy klient'),
    client_email = coalesce(o.client_email, c.email),
    total_amount = case when o.total_amount = 0 then coalesce(o.amount, 0) else o.total_amount end,
    delivery_deadline = coalesce(o.delivery_deadline, o.due_date)
from public.clients c
where c.id = o.client_id
  and c.workspace_id = o.workspace_id;

update public.orders
set client_name = coalesce(nullif(client_name, ''), 'Neznámy klient'),
    total_amount = case when total_amount = 0 then coalesce(amount, 0) else total_amount end,
    delivery_deadline = coalesce(delivery_deadline, due_date);

alter table public.orders alter column client_name set not null;

alter table public.orders drop constraint if exists orders_status_check;
update public.orders set status = 'ready_for_delivery' where status = 'review';
update public.orders set status = 'delivered' where status = 'completed';
alter table public.orders
  add constraint orders_status_check
  check (status in ('pending', 'in_production', 'ready_for_delivery', 'delivered', 'cancelled'));

create index if not exists orders_workspace_status_idx on public.orders(workspace_id, status);
create index if not exists orders_client_id_idx on public.orders(client_id);
create index if not exists orders_delivery_deadline_idx on public.orders(delivery_deadline);
create index if not exists orders_supplier_name_idx on public.orders(supplier_name);
create index if not exists orders_assigned_to_idx on public.orders(assigned_to);

create or replace function public.create_order(
  target_workspace_id uuid,
  order_title text,
  client_name text,
  order_number text,
  order_amount numeric,
  order_due_date date default null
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
  if nullif(trim(order_title), '') is null or nullif(trim(client_name), '') is null then
    raise exception 'Order title and client name are required';
  end if;
  if order_amount is null or order_amount < 0 then
    raise exception 'Order amount must be zero or greater';
  end if;

  insert into public.clients (workspace_id, name)
  values (target_workspace_id, trim(client_name))
  on conflict (workspace_id, (lower(name))) do nothing
  returning id into target_client_id;

  if target_client_id is null then
    select c.id into target_client_id
    from public.clients c
    where c.workspace_id = target_workspace_id
      and lower(c.name) = lower(trim(client_name))
    limit 1;
  end if;

  insert into public.orders (
    workspace_id, client_id, client_name, order_number, title, amount, total_amount,
    currency, due_date, delivery_deadline, created_by
  ) values (
    target_workspace_id, target_client_id, trim(client_name), order_number,
    trim(order_title), order_amount, order_amount, 'EUR', order_due_date,
    order_due_date, (select auth.uid())
  ) returning id into new_order_id;

  return query select new_order_id, target_client_id;
end;
$$;

commit;