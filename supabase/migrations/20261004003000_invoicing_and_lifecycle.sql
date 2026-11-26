begin;

alter table public.order_items
  add column if not exists tax_rate numeric(5,2) not null default 0,
  add column if not exists unit_cost numeric(10,2);
alter table public.quote_items add column if not exists unit_cost numeric(10,2);

alter table public.invoices
  add column if not exists client_name text,
  add column if not exists client_email text,
  add column if not exists billing_address text,
  add column if not exists tax_id text,
  add column if not exists notes text;

update public.invoices i
set client_name = coalesce(nullif(i.client_name, ''), c.name, o.client_name, 'Neznámy klient'),
    client_email = coalesce(i.client_email, c.email, o.client_email),
    billing_address = coalesce(i.billing_address, c.billing_address),
    tax_id = coalesce(i.tax_id, c.tax_id)
from public.orders o
left join public.clients c on c.id = o.client_id and c.workspace_id = o.workspace_id
where i.order_id = o.id and i.workspace_id = o.workspace_id;

update public.invoices i
set client_name = coalesce(nullif(i.client_name, ''), c.name, 'Neznámy klient'),
    client_email = coalesce(i.client_email, c.email),
    billing_address = coalesce(i.billing_address, c.billing_address),
    tax_id = coalesce(i.tax_id, c.tax_id)
from public.clients c
where i.client_id = c.id and i.workspace_id = c.workspace_id;

update public.invoices
set client_name = coalesce(nullif(client_name, ''), 'Neznámy klient');

alter table public.invoices alter column client_name set not null;
alter table public.payments add column if not exists idempotency_key uuid;

create unique index if not exists payments_idempotency_key_unique_idx
  on public.payments(idempotency_key) where idempotency_key is not null;
create index if not exists order_items_workspace_id_idx on public.order_items(workspace_id);
create index if not exists order_items_order_id_idx on public.order_items(order_id);

drop function if exists public.create_quote(uuid, text, uuid, text, text, character, date, text, jsonb);

create or replace function public.create_quote(
  p_workspace_id uuid,
  p_quote_number text,
  p_client_id uuid,
  p_client_name text,
  p_client_email text,
  p_currency char(3),
  p_valid_until date,
  p_notes text,
  p_items jsonb,
  p_inquiry_id uuid default null
)
returns table (quote_id uuid, subtotal numeric(10,2), tax_amount numeric(10,2), total_amount numeric(10,2), created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote_id uuid;
  v_existing_quote record;
  v_inquiry_status text;
  v_subtotal numeric(10,2) := 0;
  v_tax_amount numeric(10,2) := 0;
  v_total_amount numeric(10,2) := 0;
  v_item record;
  v_item_subtotal numeric(10,2);
  v_item_tax numeric(10,2);
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  if nullif(trim(p_quote_number), '') is null or nullif(trim(p_client_name), '') is null then
    raise exception 'Quote number and client name are required';
  end if;
  if p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid currency'; end if;
  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p_workspace_id
  ) then raise exception 'Client does not belong to this workspace'; end if;

  if p_inquiry_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_inquiry_id::text, 0));
    select i.status into v_inquiry_status from public.inquiries i
    where i.id = p_inquiry_id and i.workspace_id = p_workspace_id for update;
    if not found then raise exception 'Inquiry does not belong to this workspace'; end if;
    if v_inquiry_status = 'rejected' then raise exception 'A rejected inquiry cannot be quoted'; end if;
    select q.id, q.subtotal, q.tax_amount, q.total_amount into v_existing_quote
    from public.quotes q where q.workspace_id = p_workspace_id and q.inquiry_id = p_inquiry_id
    order by q.created_at desc limit 1;
    if found then
      update public.inquiries set status = 'quoted' where id = p_inquiry_id and workspace_id = p_workspace_id;
      return query select v_existing_quote.id, v_existing_quote.subtotal, v_existing_quote.tax_amount, v_existing_quote.total_amount, false;
      return;
    end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then raise exception 'Quote items must be an array'; end if;
  if jsonb_array_length(p_items) = 0 then raise exception 'At least one quote item is required'; end if;

  for v_item in select item.description, item.quantity, item.unit_price, item.unit_cost, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, unit_cost numeric, tax_rate numeric)
  loop
    if nullif(trim(v_item.description), '') is null or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
      or v_item.unit_cost is null or v_item.unit_cost < 0
      or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then
      raise exception 'Invalid quote item';
    end if;
    v_item_subtotal := round(v_item.quantity * v_item.unit_price, 2);
    v_item_tax := round(v_item_subtotal * v_item.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_item_subtotal;
    v_tax_amount := v_tax_amount + v_item_tax;
  end loop;
  v_total_amount := v_subtotal + v_tax_amount;

  insert into public.quotes (
    workspace_id, inquiry_id, client_id, client_name, client_email, quote_number, status,
    currency, subtotal, tax_amount, total_amount, valid_until, notes, created_by
  ) values (
    p_workspace_id, p_inquiry_id, p_client_id, trim(p_client_name), nullif(trim(p_client_email), ''),
    trim(p_quote_number), 'draft', p_currency, v_subtotal, v_tax_amount, v_total_amount,
    p_valid_until, p_notes, (select auth.uid())
  ) returning id into v_quote_id;

  for v_item in select item.description, item.quantity, item.unit_price, item.unit_cost, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, unit_cost numeric, tax_rate numeric)
  loop
    insert into public.quote_items (workspace_id, quote_id, description, quantity, unit_price, unit_cost, tax_rate)
    values (p_workspace_id, v_quote_id, trim(v_item.description), v_item.quantity, v_item.unit_price, v_item.unit_cost, v_item.tax_rate);
  end loop;
  if p_inquiry_id is not null then
    update public.inquiries set status = 'quoted' where id = p_inquiry_id and workspace_id = p_workspace_id;
  end if;
  return query select v_quote_id, v_subtotal, v_tax_amount, v_total_amount, true;
end;
$$;

create or replace function public.create_order_from_quote(p_workspace_id uuid, p_quote_id uuid, p_order_number text)
returns table (order_id uuid, created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote public.quotes%rowtype;
  v_order_id uuid;
  v_title text;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace membership required'; end if;
  if nullif(trim(p_order_number), '') is null then raise exception 'Order number is required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_quote_id::text, 1));
  select q.* into v_quote from public.quotes q where q.id = p_quote_id and q.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Quote does not belong to this workspace'; end if;
  if v_quote.status <> 'accepted' then raise exception 'Only an accepted quote can create an order'; end if;
  select o.id into v_order_id from public.orders o where o.workspace_id = p_workspace_id and o.quote_id = p_quote_id limit 1;
  if found then return query select v_order_id, false; return; end if;

  select qi.description into v_title from public.quote_items qi
  where qi.workspace_id = p_workspace_id and qi.quote_id = p_quote_id
  order by qi.created_at, qi.id limit 1;
  insert into public.orders (
    workspace_id, quote_id, client_id, client_name, client_email, order_number, title,
    status, amount, total_amount, currency, created_by
  ) values (
    p_workspace_id, p_quote_id, v_quote.client_id, v_quote.client_name, v_quote.client_email,
    trim(p_order_number), coalesce(nullif(trim(v_title), ''), v_quote.quote_number),
    'pending', v_quote.total_amount, v_quote.total_amount, v_quote.currency, (select auth.uid())
  ) returning id into v_order_id;
  insert into public.order_items (workspace_id, order_id, description, quantity, unit_price, unit_cost, tax_rate)
  select qi.workspace_id, v_order_id, qi.description, qi.quantity, qi.unit_price, qi.unit_cost, qi.tax_rate
  from public.quote_items qi where qi.workspace_id = p_workspace_id and qi.quote_id = p_quote_id;
  return query select v_order_id, true;
end;
$$;

create or replace function public.create_invoice(
  p_workspace_id uuid, p_invoice_number text, p_currency char(3), p_items jsonb,
  p_due_at timestamptz default null, p_notes text default null, p_order_id uuid default null,
  p_client_id uuid default null, p_client_name text default null, p_client_email text default null,
  p_billing_address text default null, p_tax_id text default null
)
returns table (invoice_id uuid, subtotal numeric(10,2), tax_amount numeric(10,2), total_amount numeric(10,2), created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice_id uuid;
  v_order public.orders%rowtype;
  v_subtotal numeric(10,2) := 0;
  v_tax_amount numeric(10,2) := 0;
  v_total_amount numeric(10,2) := 0;
  v_item record;
  v_item_subtotal numeric(10,2);
  v_item_tax numeric(10,2);
  v_client_id uuid := p_client_id;
  v_client_name text := p_client_name;
  v_client_email text := p_client_email;
  v_billing_address text := p_billing_address;
  v_tax_id text := p_tax_id;
  v_currency char(3) := p_currency;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace membership required'; end if;
  if nullif(trim(p_invoice_number), '') is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid invoice number or currency'; end if;
  if p_order_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_order_id::text, 2));
    select o.* into v_order from public.orders o where o.id = p_order_id and o.workspace_id = p_workspace_id for update;
    if not found then raise exception 'Order does not belong to this workspace'; end if;
    if v_order.status <> 'delivered' then raise exception 'Only a delivered order can be invoiced'; end if;
    select i.id, i.subtotal, i.tax_amount, i.total_amount into v_invoice_id, v_subtotal, v_tax_amount, v_total_amount
    from public.invoices i where i.workspace_id = p_workspace_id and i.order_id = p_order_id
    order by i.created_at desc limit 1;
    if found then return query select v_invoice_id, v_subtotal, v_tax_amount, v_total_amount, false; return; end if;
    v_client_id := v_order.client_id;
    v_client_name := v_order.client_name;
    v_client_email := v_order.client_email;
    v_currency := v_order.currency;
    if v_client_id is not null then
      select coalesce(nullif(trim(v_billing_address), ''), c.billing_address),
             coalesce(nullif(trim(v_tax_id), ''), c.tax_id)
      into v_billing_address, v_tax_id
      from public.clients c where c.id = v_client_id and c.workspace_id = p_workspace_id;
    end if;
  elsif nullif(trim(v_client_name), '') is null then
    raise exception 'Client name is required for a standalone invoice';
  end if;
  if v_client_id is not null and not exists (select 1 from public.clients c where c.id = v_client_id and c.workspace_id = p_workspace_id) then
    raise exception 'Client does not belong to this workspace';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Invoice items are required'; end if;

  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    if nullif(trim(v_item.description), '') is null or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
      or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then raise exception 'Invalid invoice item'; end if;
    v_item_subtotal := round(v_item.quantity * v_item.unit_price, 2);
    v_item_tax := round(v_item_subtotal * v_item.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_item_subtotal;
    v_tax_amount := v_tax_amount + v_item_tax;
  end loop;
  v_total_amount := v_subtotal + v_tax_amount;

  insert into public.invoices (
    workspace_id, order_id, client_id, client_name, client_email, billing_address, tax_id,
    invoice_number, status, currency, subtotal, tax_amount, total_amount, due_at, notes
  ) values (
    p_workspace_id, p_order_id, v_client_id, trim(v_client_name), nullif(trim(v_client_email), ''),
    nullif(trim(v_billing_address), ''), nullif(trim(v_tax_id), ''), trim(p_invoice_number),
    'draft', v_currency, v_subtotal, v_tax_amount, v_total_amount, p_due_at, p_notes
  ) returning id into v_invoice_id;
  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price, tax_rate)
    values (p_workspace_id, v_invoice_id, trim(v_item.description), v_item.quantity, v_item.unit_price, v_item.tax_rate);
  end loop;
  return query select v_invoice_id, v_subtotal, v_tax_amount, v_total_amount, true;
end;
$$;

create or replace function public.update_invoice_draft(
  p_workspace_id uuid, p_invoice_id uuid, p_invoice_number text, p_client_name text,
  p_client_email text, p_billing_address text, p_tax_id text, p_currency char(3),
  p_due_at timestamptz, p_notes text, p_items jsonb
)
returns table (subtotal numeric(10,2), tax_amount numeric(10,2), total_amount numeric(10,2))
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_subtotal numeric(10,2) := 0;
  v_tax_amount numeric(10,2) := 0;
  v_total_amount numeric(10,2) := 0;
  v_item record;
  v_item_subtotal numeric(10,2);
  v_item_tax numeric(10,2);
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace membership required'; end if;
  select i.* into v_invoice from public.invoices i where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found or v_invoice.status <> 'draft' then raise exception 'Only draft invoices can be edited'; end if;
  if exists (select 1 from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id) then raise exception 'Invoice with payments cannot be edited'; end if;
  if nullif(trim(p_invoice_number), '') is null or nullif(trim(p_client_name), '') is null or p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid invoice details'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then raise exception 'Invoice items are required'; end if;
  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    if nullif(trim(v_item.description), '') is null or v_item.quantity is null or v_item.quantity <= 0 or v_item.unit_price is null or v_item.unit_price < 0 or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then raise exception 'Invalid invoice item'; end if;
    v_item_subtotal := round(v_item.quantity * v_item.unit_price, 2);
    v_item_tax := round(v_item_subtotal * v_item.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_item_subtotal;
    v_tax_amount := v_tax_amount + v_item_tax;
  end loop;
  v_total_amount := v_subtotal + v_tax_amount;
  update public.invoices set invoice_number = trim(p_invoice_number), client_name = trim(p_client_name),
    client_email = nullif(trim(p_client_email), ''), billing_address = nullif(trim(p_billing_address), ''),
    tax_id = nullif(trim(p_tax_id), ''), currency = p_currency, due_at = p_due_at, notes = p_notes,
    subtotal = v_subtotal, tax_amount = v_tax_amount, total_amount = v_total_amount
  where id = p_invoice_id and workspace_id = p_workspace_id;
  delete from public.invoice_items where invoice_id = p_invoice_id and workspace_id = p_workspace_id;
  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price, tax_rate)
    values (p_workspace_id, p_invoice_id, trim(v_item.description), v_item.quantity, v_item.unit_price, v_item.tax_rate);
  end loop;
  return query select v_subtotal, v_tax_amount, v_total_amount;
end;
$$;

create or replace function public.transition_invoice_status(p_workspace_id uuid, p_invoice_id uuid, p_target_status text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_next_status text;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace membership required'; end if;
  select i.* into v_invoice from public.invoices i where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if p_target_status = v_invoice.status then return v_invoice.status; end if;
  if p_target_status = 'issued' and v_invoice.status = 'draft' then
    if not exists (select 1 from public.invoice_items ii where ii.invoice_id = p_invoice_id and ii.workspace_id = p_workspace_id) then
      raise exception 'Invoice requires at least one line item before issue';
    end if;
    v_next_status := case when v_invoice.due_at is not null and v_invoice.due_at < now() then 'overdue' else 'issued' end;
    update public.invoices set status = v_next_status, issued_at = coalesce(issued_at, now()) where id = p_invoice_id and workspace_id = p_workspace_id;
    return v_next_status;
  end if;
  if p_target_status = 'cancelled' and v_invoice.status in ('draft', 'issued', 'overdue') then
    if exists (select 1 from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id) then
      raise exception 'An invoice with payments cannot be cancelled';
    end if;
    update public.invoices set status = 'cancelled' where id = p_invoice_id and workspace_id = p_workspace_id;
    return 'cancelled';
  end if;
  raise exception 'Unsupported invoice status transition';
end;
$$;

create or replace function public.mark_workspace_invoices_overdue(target_workspace_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare changed_count integer;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(target_workspace_id) then raise exception 'Workspace membership required'; end if;
  update public.invoices i set status = 'overdue'
  where i.workspace_id = target_workspace_id and i.status = 'issued' and i.due_at < now()
    and i.total_amount > coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id and p.workspace_id = i.workspace_id), 0);
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;

create or replace function public.register_invoice_payment(
  p_workspace_id uuid, p_invoice_id uuid, p_amount numeric(10,2), p_paid_at timestamptz,
  p_reference text, p_idempotency_key uuid
)
returns table (payment_id uuid, invoice_status text, amount_paid numeric(10,2), balance numeric(10,2), created boolean)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invoice public.invoices%rowtype;
  v_payment_id uuid;
  v_paid numeric(10,2);
  v_remaining numeric(10,2);
  v_status text;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then raise exception 'Workspace membership required'; end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  select i.* into v_invoice from public.invoices i where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  select p.id into v_payment_id from public.payments p where p.idempotency_key = p_idempotency_key and p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id limit 1;
  if found then
    select coalesce(sum(p.amount), 0) into v_paid from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id;
    return query select v_payment_id, v_invoice.status, v_paid, greatest(v_invoice.total_amount - v_paid, 0), false;
    return;
  end if;
  if v_invoice.status not in ('issued', 'overdue') then raise exception 'Only issued invoices can receive payments'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be positive'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id;
  v_remaining := v_invoice.total_amount - v_paid;
  if p_amount > v_remaining then raise exception 'Payment exceeds the outstanding balance'; end if;
  insert into public.payments (workspace_id, invoice_id, amount, currency, paid_at, reference, idempotency_key)
  values (p_workspace_id, p_invoice_id, p_amount, v_invoice.currency, coalesce(p_paid_at, now()), nullif(trim(p_reference), ''), p_idempotency_key)
  returning id into v_payment_id;
  v_paid := v_paid + p_amount;
  v_remaining := greatest(v_invoice.total_amount - v_paid, 0);
  v_status := case when v_remaining = 0 then 'paid' when v_invoice.due_at is not null and v_invoice.due_at < now() then 'overdue' else 'issued' end;
  update public.invoices set status = v_status, paid_at = case when v_status = 'paid' then coalesce(p_paid_at, now()) else null end
  where id = p_invoice_id and workspace_id = p_workspace_id;
  return query select v_payment_id, v_status, v_paid, v_remaining, true;
end;
$$;

revoke all on function public.create_quote(uuid, text, uuid, text, text, character, date, text, jsonb, uuid) from public;
grant execute on function public.create_quote(uuid, text, uuid, text, text, character, date, text, jsonb, uuid) to authenticated;
revoke all on function public.create_order_from_quote(uuid, uuid, text) from public;
grant execute on function public.create_order_from_quote(uuid, uuid, text) to authenticated;
revoke all on function public.create_invoice(uuid, text, character, jsonb, timestamp with time zone, text, uuid, uuid, text, text, text, text) from public;
grant execute on function public.create_invoice(uuid, text, character, jsonb, timestamp with time zone, text, uuid, uuid, text, text, text, text) to authenticated;
revoke all on function public.update_invoice_draft(uuid, uuid, text, text, text, text, text, character, timestamp with time zone, text, jsonb) from public;
grant execute on function public.update_invoice_draft(uuid, uuid, text, text, text, text, text, character, timestamp with time zone, text, jsonb) to authenticated;
revoke all on function public.transition_invoice_status(uuid, uuid, text) from public;
grant execute on function public.transition_invoice_status(uuid, uuid, text) to authenticated;
revoke all on function public.mark_workspace_invoices_overdue(uuid) from public;
grant execute on function public.mark_workspace_invoices_overdue(uuid) to authenticated;
revoke all on function public.register_invoice_payment(uuid, uuid, numeric, timestamp with time zone, text, uuid) from public;
grant execute on function public.register_invoice_payment(uuid, uuid, numeric, timestamp with time zone, text, uuid) to authenticated;
revoke insert, update, delete on public.invoices, public.invoice_items, public.payments from authenticated;
grant select on public.invoices, public.invoice_items, public.payments to authenticated;

commit;