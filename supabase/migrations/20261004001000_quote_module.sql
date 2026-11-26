begin;

alter table public.quotes
  add column if not exists client_name text,
  add column if not exists client_email text;

update public.quotes q
set client_name = coalesce(nullif(q.client_name, ''), c.name, 'Neznámy klient'),
    client_email = coalesce(q.client_email, c.email)
from public.clients c
where c.id = q.client_id
  and c.workspace_id = q.workspace_id;

update public.quotes
set client_name = coalesce(nullif(client_name, ''), 'Neznámy klient');

alter table public.quotes alter column client_name set not null;

create or replace function public.create_quote(
  p_workspace_id uuid,
  p_quote_number text,
  p_client_id uuid,
  p_client_name text,
  p_client_email text,
  p_currency char(3),
  p_valid_until date,
  p_notes text,
  p_items jsonb
)
returns table (quote_id uuid, subtotal numeric(10,2), tax_amount numeric(10,2), total_amount numeric(10,2))
language plpgsql
security definer
set search_path = public
as $$
declare
  v_quote_id uuid;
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
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'Quote items must be an array';
  end if;
  if jsonb_array_length(p_items) = 0 then
    raise exception 'At least one quote item is required';
  end if;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(
      description text,
      quantity numeric,
      unit_price numeric,
      tax_rate numeric
    )
  loop
    if nullif(trim(v_item.description), '') is null
      or v_item.quantity is null or v_item.quantity <= 0
      or v_item.unit_price is null or v_item.unit_price < 0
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
    workspace_id, client_id, client_name, client_email, quote_number, status,
    currency, subtotal, tax_amount, total_amount, valid_until, notes, created_by
  ) values (
    p_workspace_id, p_client_id, trim(p_client_name), nullif(trim(p_client_email), ''),
    trim(p_quote_number), 'draft', p_currency, v_subtotal, v_tax_amount,
    v_total_amount, p_valid_until, p_notes, (select auth.uid())
  ) returning id into v_quote_id;

  for v_item in
    select item.description, item.quantity, item.unit_price, item.tax_rate
    from jsonb_to_recordset(p_items) as item(
      description text,
      quantity numeric,
      unit_price numeric,
      tax_rate numeric
    )
  loop
    insert into public.quote_items (
      workspace_id, quote_id, description, quantity, unit_price, tax_rate
    ) values (
      p_workspace_id, v_quote_id, trim(v_item.description), v_item.quantity,
      v_item.unit_price, v_item.tax_rate
    );
  end loop;

  return query select v_quote_id, v_subtotal, v_tax_amount, v_total_amount;
end;
$$;

revoke all on function public.create_quote(uuid, text, uuid, text, text, character, date, text, jsonb) from public;
grant execute on function public.create_quote(uuid, text, uuid, text, text, character, date, text, jsonb) to authenticated;

commit;