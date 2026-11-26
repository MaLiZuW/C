create extension if not exists pgcrypto;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null,
  legal_name text,
  email text,
  phone text,
  billing_address text,
  tax_id text,
  default_currency char(3) not null default 'EUR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, workspace_id)
);

create table public.inquiries (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  client_id uuid,
  client_name text not null,
  client_email text,
  subject text not null,
  raw_text text not null,
  status text not null default 'new' check (status in ('new', 'in_review', 'quoted', 'rejected')),
  estimated_value numeric(10,2) not null default 0 check (estimated_value >= 0),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete set null (client_id)
);

create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  inquiry_id uuid,
  client_id uuid,
  client_name text not null,
  client_email text,
  quote_number text not null,
  status text not null default 'draft' check (status in ('draft', 'sent', 'accepted', 'declined')),
  currency char(3) not null default 'EUR',
  subtotal numeric(10,2) not null default 0 check (subtotal >= 0),
  tax_amount numeric(10,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  valid_until date,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, quote_number),
  unique (id, workspace_id),
  foreign key (inquiry_id, workspace_id) references public.inquiries(id, workspace_id) on delete set null (inquiry_id),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete set null (client_id)
);

create table public.quote_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  quote_id uuid not null,
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  unit_cost numeric(10,2) check (unit_cost is null or unit_cost >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  created_at timestamptz not null default now(),
  foreign key (quote_id, workspace_id) references public.quotes(id, workspace_id) on delete cascade
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  quote_id uuid,
  client_id uuid,
  client_name text not null,
  client_email text,
  order_number text not null,
  title text not null,
  status text not null default 'pending' check (status in ('pending', 'in_production', 'ready_for_delivery', 'delivered', 'cancelled')),
  amount numeric(10,2) not null default 0 check (amount >= 0),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  currency char(3) not null default 'EUR',
  due_date date,
  delivery_deadline date,
  supplier_name text,
  internal_notes text,
  assigned_to uuid references public.profiles(id) on delete set null,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, order_number),
  unique (quote_id),
  unique (id, workspace_id),
  foreign key (quote_id, workspace_id) references public.quotes(id, workspace_id) on delete set null (quote_id),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete set null (client_id)
);

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid not null,
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  unit_cost numeric(10,2) check (unit_cost is null or unit_cost >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  created_at timestamptz not null default now(),
  foreign key (order_id, workspace_id) references public.orders(id, workspace_id) on delete cascade
);

create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  order_id uuid,
  client_id uuid,
  client_name text not null,
  client_email text,
  billing_address text,
  tax_id text,
  invoice_number text not null,
  status text not null default 'draft' check (status in ('draft', 'issued', 'paid', 'overdue', 'cancelled')),
  currency char(3) not null default 'EUR',
  subtotal numeric(10,2) not null default 0 check (subtotal >= 0),
  tax_amount numeric(10,2) not null default 0 check (tax_amount >= 0),
  total_amount numeric(10,2) not null default 0 check (total_amount >= 0),
  issued_at timestamptz,
  due_at timestamptz,
  paid_at timestamptz,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, invoice_number),
  unique (id, workspace_id),
  foreign key (order_id, workspace_id) references public.orders(id, workspace_id) on delete set null (order_id),
  foreign key (client_id, workspace_id) references public.clients(id, workspace_id) on delete set null (client_id)
);

create table public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null,
  description text not null,
  quantity numeric(10,2) not null default 1 check (quantity > 0),
  unit_price numeric(10,2) not null check (unit_price >= 0),
  tax_rate numeric(5,2) not null default 0 check (tax_rate between 0 and 100),
  created_at timestamptz not null default now(),
  foreign key (invoice_id, workspace_id) references public.invoices(id, workspace_id) on delete cascade
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(10,2) not null check (amount > 0),
  currency char(3) not null default 'EUR',
  paid_at timestamptz not null default now(),
  reference text,
  idempotency_key uuid,
  created_at timestamptz not null default now(),
  foreign key (invoice_id, workspace_id) references public.invoices(id, workspace_id) on delete cascade
);

create or replace function public.is_workspace_member(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = target_workspace_id
      and user_id = (select auth.uid())
  );
$$;

create or replace function public.is_workspace_admin(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = target_workspace_id
      and user_id = (select auth.uid())
      and role in ('owner', 'admin')
  );
$$;

create or replace function public.is_workspace_owner(target_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.workspace_members
    where workspace_id = target_workspace_id
      and user_id = (select auth.uid())
      and role = 'owner'
  );
$$;

create or replace function public.create_workspace(workspace_name text)
returns table (id uuid, name text)
language plpgsql
security definer
set search_path = public
as $$
declare
  new_workspace_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Authentication required';
  end if;
  if nullif(trim(workspace_name), '') is null then
    raise exception 'Workspace name is required';
  end if;

  insert into public.workspaces (name, created_by)
  values (trim(workspace_name), (select auth.uid()))
  returning workspaces.id into new_workspace_id;

  insert into public.workspace_members (workspace_id, user_id, role)
  values (new_workspace_id, (select auth.uid()), 'owner');

  return query select new_workspace_id, trim(workspace_name);
end;
$$;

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
  if p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a three-letter uppercase code';
  end if;
  if p_client_id is not null and not exists (
    select 1 from public.clients c where c.id = p_client_id and c.workspace_id = p_workspace_id
  ) then
    raise exception 'Client does not belong to this workspace';
  end if;
  if p_inquiry_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_inquiry_id::text, 0));
    select i.status into v_inquiry_status
    from public.inquiries i
    where i.id = p_inquiry_id and i.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'Inquiry does not belong to this workspace';
    end if;
    if v_inquiry_status = 'rejected' then
      raise exception 'A rejected inquiry cannot be quoted';
    end if;
    select q.id, q.subtotal, q.tax_amount, q.total_amount into v_existing_quote
    from public.quotes q
    where q.workspace_id = p_workspace_id and q.inquiry_id = p_inquiry_id
    order by q.created_at desc
    limit 1;
    if found then
      update public.inquiries set status = 'quoted' where id = p_inquiry_id and workspace_id = p_workspace_id;
      return query select v_existing_quote.id, v_existing_quote.subtotal, v_existing_quote.tax_amount, v_existing_quote.total_amount, false;
      return;
    end if;
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Quote items must be an array';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'At least one quote item is required';
  end if;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.unit_cost, item.tax_rate
    from jsonb_to_recordset(p_items) as item(
      description text,
      quantity numeric,
      unit_price numeric,
      unit_cost numeric,
      tax_rate numeric
    )
  loop
    if nullif(trim(v_item.description), '') is null
      or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
      or v_item.unit_cost is null or v_item.unit_cost < 0
      or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then
      raise exception 'Quote items require a description, positive quantity, non-negative price, and tax between 0 and 100';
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
    trim(p_quote_number), 'draft', p_currency, v_subtotal, v_tax_amount,
    v_total_amount, p_valid_until, p_notes, (select auth.uid())
  ) returning id into v_quote_id;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.unit_cost, item.tax_rate
    from jsonb_to_recordset(p_items) as item(
      description text,
      quantity numeric,
      unit_price numeric,
      unit_cost numeric,
      tax_rate numeric
    )
  loop
    insert into public.quote_items (
      workspace_id, quote_id, description, quantity, unit_price, unit_cost, tax_rate
    ) values (
      p_workspace_id, v_quote_id, trim(v_item.description), v_item.quantity,
      v_item.unit_price, v_item.unit_cost, v_item.tax_rate
    );
  end loop;

  if p_inquiry_id is not null then
    update public.inquiries set status = 'quoted' where id = p_inquiry_id and workspace_id = p_workspace_id;
  end if;

  return query select v_quote_id, v_subtotal, v_tax_amount, v_total_amount, true;
end;
$$;

create or replace function public.create_order_from_quote(
  p_workspace_id uuid,
  p_quote_id uuid,
  p_order_number text
)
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
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  if nullif(trim(p_order_number), '') is null then
    raise exception 'Order number is required';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_quote_id::text, 1));
  select q.* into v_quote
  from public.quotes q
  where q.id = p_quote_id and q.workspace_id = p_workspace_id
  for update;
  if not found then
    raise exception 'Quote does not belong to this workspace';
  end if;
  if v_quote.status <> 'accepted' then
    raise exception 'Only an accepted quote can create an order';
  end if;

  select o.id into v_order_id
  from public.orders o
  where o.workspace_id = p_workspace_id and o.quote_id = p_quote_id
  limit 1;
  if found then
    return query select v_order_id, false;
    return;
  end if;

  select qi.description into v_title
  from public.quote_items qi
  where qi.workspace_id = p_workspace_id and qi.quote_id = p_quote_id
  order by qi.created_at, qi.id
  limit 1;
  v_title := coalesce(nullif(trim(v_title), ''), v_quote.quote_number);

  insert into public.orders (
    workspace_id, quote_id, client_id, client_name, client_email,
    order_number, title, status, amount, total_amount, currency,
    created_by
  ) values (
    p_workspace_id, p_quote_id, v_quote.client_id, v_quote.client_name,
    v_quote.client_email, trim(p_order_number), v_title, 'pending',
    v_quote.total_amount, v_quote.total_amount, v_quote.currency,
    (select auth.uid())
  ) returning id into v_order_id;

  insert into public.order_items (
    workspace_id, order_id, description, quantity, unit_price, unit_cost, tax_rate
  )
  select qi.workspace_id, v_order_id, qi.description, qi.quantity, qi.unit_price, qi.unit_cost, qi.tax_rate
  from public.quote_items qi
  where qi.workspace_id = p_workspace_id and qi.quote_id = p_quote_id;

  return query select v_order_id, true;
end;
$$;

create or replace function public.create_invoice(
  p_workspace_id uuid,
  p_invoice_number text,
  p_currency char(3),
  p_items jsonb,
  p_due_at timestamptz default null,
  p_notes text default null,
  p_order_id uuid default null,
  p_client_id uuid default null,
  p_client_name text default null,
  p_client_email text default null,
  p_billing_address text default null,
  p_tax_id text default null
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
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  if nullif(trim(p_invoice_number), '') is null then
    raise exception 'Invoice number is required';
  end if;
  if p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Currency must be a three-letter uppercase code';
  end if;

  if p_order_id is not null then
    perform pg_advisory_xact_lock(hashtextextended(p_order_id::text, 2));
    select o.* into v_order
    from public.orders o
    where o.id = p_order_id and o.workspace_id = p_workspace_id
    for update;
    if not found then
      raise exception 'Order does not belong to this workspace';
    end if;
    if v_order.status <> 'delivered' then
      raise exception 'Only a delivered order can be invoiced';
    end if;
    select i.id, i.subtotal, i.tax_amount, i.total_amount into v_invoice_id, v_subtotal, v_tax_amount, v_total_amount
    from public.invoices i
    where i.workspace_id = p_workspace_id and i.order_id = p_order_id
    order by i.created_at desc
    limit 1;
    if found then
      return query select v_invoice_id, v_subtotal, v_tax_amount, v_total_amount, false;
      return;
    end if;
    v_client_id := v_order.client_id;
    v_client_name := v_order.client_name;
    v_client_email := v_order.client_email;
    v_currency := v_order.currency;
    if v_client_id is not null then
      select coalesce(nullif(trim(v_billing_address), ''), c.billing_address),
             coalesce(nullif(trim(v_tax_id), ''), c.tax_id)
      into v_billing_address, v_tax_id
      from public.clients c
      where c.id = v_client_id and c.workspace_id = p_workspace_id;
    end if;
  elsif nullif(trim(v_client_name), '') is null then
    raise exception 'Client name is required for a standalone invoice';
  end if;

  if v_client_id is not null and not exists (
    select 1 from public.clients c where c.id = v_client_id and c.workspace_id = p_workspace_id
  ) then
    raise exception 'Client does not belong to this workspace';
  end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one invoice item is required';
  end if;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    if nullif(trim(v_item.description), '') is null
      or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
      or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then
      raise exception 'Invoice items require a description, positive quantity, non-negative price, and tax between 0 and 100';
    end if;
    v_item_subtotal := round(v_item.quantity * v_item.unit_price, 2);
    v_item_tax := round(v_item_subtotal * v_item.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_item_subtotal;
    v_tax_amount := v_tax_amount + v_item_tax;
  end loop;
  v_total_amount := v_subtotal + v_tax_amount;

  insert into public.invoices (
    workspace_id, order_id, client_id, client_name, client_email, billing_address,
    tax_id, invoice_number, status, currency, subtotal, tax_amount, total_amount,
    due_at, notes
  ) values (
    p_workspace_id, p_order_id, v_client_id, trim(v_client_name), nullif(trim(v_client_email), ''),
    nullif(trim(v_billing_address), ''), nullif(trim(v_tax_id), ''), trim(p_invoice_number),
    'draft', v_currency, v_subtotal, v_tax_amount, v_total_amount, p_due_at, p_notes
  ) returning id into v_invoice_id;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    insert into public.invoice_items (workspace_id, invoice_id, description, quantity, unit_price, tax_rate)
    values (p_workspace_id, v_invoice_id, trim(v_item.description), v_item.quantity, v_item.unit_price, v_item.tax_rate);
  end loop;

  return query select v_invoice_id, v_subtotal, v_tax_amount, v_total_amount, true;
end;
$$;

create or replace function public.update_invoice_draft(
  p_workspace_id uuid,
  p_invoice_id uuid,
  p_invoice_number text,
  p_client_name text,
  p_client_email text,
  p_billing_address text,
  p_tax_id text,
  p_currency char(3),
  p_due_at timestamptz,
  p_notes text,
  p_items jsonb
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
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  select i.* into v_invoice from public.invoices i
  where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if v_invoice.status <> 'draft' then raise exception 'Only draft invoices can be edited'; end if;
  if exists (select 1 from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id) then
    raise exception 'An invoice with payments cannot be edited';
  end if;
  if nullif(trim(p_invoice_number), '') is null or nullif(trim(p_client_name), '') is null then
    raise exception 'Invoice number and client name are required';
  end if;
  if p_currency !~ '^[A-Z]{3}$' then raise exception 'Invalid currency'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one invoice item is required';
  end if;

  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
  loop
    if nullif(trim(v_item.description), '') is null or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
      or v_item.tax_rate is null or v_item.tax_rate < 0 or v_item.tax_rate > 100 then
      raise exception 'Invalid invoice item';
    end if;
    v_item_subtotal := round(v_item.quantity * v_item.unit_price, 2);
    v_item_tax := round(v_item_subtotal * v_item.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_item_subtotal;
    v_tax_amount := v_tax_amount + v_item_tax;
  end loop;
  v_total_amount := v_subtotal + v_tax_amount;

  update public.invoices set
    invoice_number = trim(p_invoice_number), client_name = trim(p_client_name),
    client_email = nullif(trim(p_client_email), ''), billing_address = nullif(trim(p_billing_address), ''),
    tax_id = nullif(trim(p_tax_id), ''), currency = p_currency, due_at = p_due_at,
    notes = p_notes, subtotal = v_subtotal, tax_amount = v_tax_amount, total_amount = v_total_amount
  where id = p_invoice_id and workspace_id = p_workspace_id;
  delete from public.invoice_items where invoice_id = p_invoice_id and workspace_id = p_workspace_id;
  for v_item in select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(description text, quantity numeric, unit_price numeric, tax_rate numeric)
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
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  select i.* into v_invoice from public.invoices i
  where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Invoice not found'; end if;
  if p_target_status = v_invoice.status then return v_invoice.status; end if;
  if p_target_status = 'issued' and v_invoice.status = 'draft' then
    if not exists (select 1 from public.invoice_items ii where ii.invoice_id = p_invoice_id and ii.workspace_id = p_workspace_id) then
      raise exception 'Invoice requires at least one line item before issue';
    end if;
    v_next_status := case when v_invoice.due_at is not null and v_invoice.due_at < now() then 'overdue' else 'issued' end;
    update public.invoices set status = v_next_status, issued_at = coalesce(issued_at, now())
    where id = p_invoice_id and workspace_id = p_workspace_id;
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
declare
  changed_count integer;
begin
  if (select auth.uid()) is null or not public.is_workspace_member(target_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  update public.invoices i set status = 'overdue'
  where i.workspace_id = target_workspace_id
    and i.status = 'issued'
    and i.due_at < now()
    and i.total_amount > coalesce((select sum(p.amount) from public.payments p where p.invoice_id = i.id and p.workspace_id = i.workspace_id), 0);
  get diagnostics changed_count = row_count;
  return changed_count;
end;
$$;

create or replace function public.register_invoice_payment(
  p_workspace_id uuid,
  p_invoice_id uuid,
  p_amount numeric(10,2),
  p_paid_at timestamptz,
  p_reference text,
  p_idempotency_key uuid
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
  if (select auth.uid()) is null or not public.is_workspace_member(p_workspace_id) then
    raise exception 'Workspace membership required';
  end if;
  if p_idempotency_key is null then raise exception 'Idempotency key is required'; end if;
  select i.* into v_invoice from public.invoices i
  where i.id = p_invoice_id and i.workspace_id = p_workspace_id for update;
  if not found then raise exception 'Invoice not found'; end if;

  select p.id into v_payment_id from public.payments p
  where p.idempotency_key = p_idempotency_key and p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id
  limit 1;
  if found then
    select coalesce(sum(p.amount), 0) into v_paid from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id;
    return query select v_payment_id, v_invoice.status, v_paid, greatest(v_invoice.total_amount - v_paid, 0), false;
    return;
  end if;
  if v_invoice.status not in ('issued', 'overdue') then raise exception 'Only issued invoices can receive payments'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than zero'; end if;
  select coalesce(sum(p.amount), 0) into v_paid from public.payments p where p.invoice_id = p_invoice_id and p.workspace_id = p_workspace_id;
  v_remaining := v_invoice.total_amount - v_paid;
  if p_amount > v_remaining then raise exception 'Payment exceeds the outstanding balance'; end if;

  insert into public.payments (workspace_id, invoice_id, amount, currency, paid_at, reference, idempotency_key)
  values (p_workspace_id, p_invoice_id, p_amount, v_invoice.currency, coalesce(p_paid_at, now()), nullif(trim(p_reference), ''), p_idempotency_key)
  returning id into v_payment_id;
  v_paid := v_paid + p_amount;
  v_remaining := greatest(v_invoice.total_amount - v_paid, 0);
  v_status := case
    when v_remaining = 0 then 'paid'
    when v_invoice.due_at is not null and v_invoice.due_at < now() then 'overdue'
    else 'issued'
  end;
  update public.invoices set status = v_status, paid_at = case when v_status = 'paid' then coalesce(p_paid_at, now()) else null end
  where id = p_invoice_id and workspace_id = p_workspace_id;

  return query select v_payment_id, v_status, v_paid, v_remaining, true;
end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, full_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', new.email));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create trigger profiles_set_updated_at before update on public.profiles
  for each row execute procedure public.set_updated_at();
create trigger workspaces_set_updated_at before update on public.workspaces
  for each row execute procedure public.set_updated_at();
create trigger clients_set_updated_at before update on public.clients
  for each row execute procedure public.set_updated_at();
create trigger inquiries_set_updated_at before update on public.inquiries
  for each row execute procedure public.set_updated_at();
create trigger quotes_set_updated_at before update on public.quotes
  for each row execute procedure public.set_updated_at();
create trigger orders_set_updated_at before update on public.orders
  for each row execute procedure public.set_updated_at();
create trigger invoices_set_updated_at before update on public.invoices
  for each row execute procedure public.set_updated_at();

create index workspaces_created_by_idx on public.workspaces(created_by);
create index workspace_members_user_id_idx on public.workspace_members(user_id);
create index clients_workspace_id_idx on public.clients(workspace_id);
create unique index clients_workspace_name_unique_idx on public.clients(workspace_id, lower(name));
create index inquiries_workspace_status_idx on public.inquiries(workspace_id, status);
create index inquiries_client_id_idx on public.inquiries(client_id);
create index inquiries_created_by_idx on public.inquiries(created_by);
create index quotes_workspace_status_idx on public.quotes(workspace_id, status);
create index quotes_inquiry_id_idx on public.quotes(inquiry_id);
create index quotes_client_id_idx on public.quotes(client_id);
create index quotes_created_by_idx on public.quotes(created_by);
create index quote_items_workspace_id_idx on public.quote_items(workspace_id);
create index quote_items_quote_id_idx on public.quote_items(quote_id);
create index orders_workspace_status_idx on public.orders(workspace_id, status);
create index orders_client_id_idx on public.orders(client_id);
create index orders_delivery_deadline_idx on public.orders(delivery_deadline);
create index orders_supplier_name_idx on public.orders(supplier_name);
create index orders_assigned_to_idx on public.orders(assigned_to);
create index orders_created_by_idx on public.orders(created_by);
create index order_items_workspace_id_idx on public.order_items(workspace_id);
create index order_items_order_id_idx on public.order_items(order_id);
create index invoices_workspace_status_idx on public.invoices(workspace_id, status);
create index invoices_order_id_idx on public.invoices(order_id);
create index invoices_client_id_idx on public.invoices(client_id);
create index invoice_items_workspace_id_idx on public.invoice_items(workspace_id);
create index invoice_items_invoice_id_idx on public.invoice_items(invoice_id);
create index payments_workspace_id_idx on public.payments(workspace_id);
create index payments_invoice_id_idx on public.payments(invoice_id);
create unique index payments_idempotency_key_unique_idx on public.payments(idempotency_key) where idempotency_key is not null;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.clients enable row level security;
alter table public.inquiries enable row level security;
alter table public.quotes enable row level security;
alter table public.quote_items enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.invoices enable row level security;
alter table public.invoice_items enable row level security;
alter table public.payments enable row level security;

create policy "Users can read their own profile" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "Users can update their own profile" on public.profiles
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "Members can read their workspaces" on public.workspaces
  for select to authenticated using (public.is_workspace_member(id));
create policy "Authenticated users can create a workspace" on public.workspaces
  for insert to authenticated with check (created_by = (select auth.uid()));
create policy "Workspace admins can update their workspace" on public.workspaces
  for update to authenticated using (public.is_workspace_admin(id)) with check (public.is_workspace_admin(id));
create policy "Workspace owners can delete their workspace" on public.workspaces
  for delete to authenticated using (public.is_workspace_owner(id));

create policy "Members can read workspace memberships" on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "Workspace admins can add members" on public.workspace_members
  for insert to authenticated with check (public.is_workspace_admin(workspace_id) and role = 'member');
create policy "Workspace admins can update memberships" on public.workspace_members
  for update to authenticated using (public.is_workspace_owner(workspace_id) and user_id <> (select auth.uid()))
  with check (public.is_workspace_owner(workspace_id) and user_id <> (select auth.uid()) and role in ('admin', 'member'));
create policy "Workspace admins can delete memberships" on public.workspace_members
  for delete to authenticated using (public.is_workspace_admin(workspace_id) and user_id <> (select auth.uid()));

create policy "Workspace members can manage clients" on public.clients
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage inquiries" on public.inquiries
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage quotes" on public.quotes
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage quote items" on public.quote_items
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage orders" on public.orders
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage order items" on public.order_items
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage invoices" on public.invoices
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage invoice items" on public.invoice_items
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));
create policy "Workspace members can manage payments" on public.payments
  for all to authenticated using (public.is_workspace_member(workspace_id)) with check (public.is_workspace_member(workspace_id));

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.workspaces, public.workspace_members,
  public.clients, public.inquiries, public.quotes, public.quote_items, public.orders,
  public.order_items, public.invoices, public.invoice_items, public.payments to authenticated;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_admin(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;
grant execute on function public.create_workspace(text) to authenticated;
revoke all on function public.create_order(uuid, text, text, text, numeric, date, text) from public;
grant execute on function public.create_order(uuid, text, text, text, numeric, date, text) to authenticated;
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