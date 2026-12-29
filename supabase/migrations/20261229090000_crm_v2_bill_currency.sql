-- Supplier bills in any foreign currency, not only GBP (owner, 29 Dec 2026). PP36 and PND54 work the same.
alter table public.supplier_bills rename column total_gbp to total;
alter table public.supplier_bill_lines rename column amount_gbp to amount;
alter table public.supplier_bills add column currency text not null default 'GBP' check (currency ~ '^[A-Z]{3}$' and currency <> 'THB');

drop function public.save_supplier_bill(uuid, text, text, date, numeric, numeric, boolean, numeric, numeric, jsonb);
-- p_lines: [{label, activity_id, amount}] in the currency of the bill. They must add up to the bill.
create function public.save_supplier_bill(
  p_id uuid, p_supplier text, p_no text, p_paid_on date, p_total numeric, p_thb numeric, p_no_tax boolean, p_pp36 numeric, p_pnd54 numeric, p_lines jsonb, p_currency text default 'GBP') returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id; v text; x record; n int; tax numeric; used_thb numeric := 0; used_tax numeric := 0; a_thb numeric; a_tax numeric; acts uuid[];
begin
  if not public.is_admin() then raise exception 'Only admin records supplier bills'; end if;
  if nullif(btrim(p_supplier), '') is null then raise exception 'Choose the supplier'; end if;
  if nullif(btrim(p_no), '') is null then raise exception 'Type the bill number'; end if;
  if p_paid_on is null then raise exception 'Enter the date it was paid'; end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' or p_currency = 'THB' then raise exception 'Choose the currency of the bill'; end if;
  if coalesce(p_total, 0) <= 0 or coalesce(p_thb, 0) <= 0 then raise exception 'Type the bill total and the THB that left the bank'; end if;
  if p_pp36 < 0 or p_pnd54 < 0 then raise exception 'Type the tax as a number'; end if;
  n := coalesce(jsonb_array_length(p_lines), 0);
  if n = 0 or exists (select 1 from jsonb_array_elements(p_lines) e where nullif(btrim(e->>'label'), '') is null or coalesce((e->>'amount')::numeric, 0) <= 0) then
    raise exception 'Every line needs a name and an amount';
  end if;
  if exists (select 1 from jsonb_array_elements(p_lines) e where e->>'activity_id' is null) then raise exception 'Choose the activity of every line'; end if;
  if (select sum((e->>'amount')::numeric) from jsonb_array_elements(p_lines) e) <> p_total then raise exception 'The lines must add up to the bill'; end if;
  if exists (select 1 from public.supplier_bills b where lower(b.supplier) = lower(btrim(p_supplier)) and lower(b.bill_no) = lower(btrim(p_no)) and b.id is distinct from p_id) then
    raise exception 'Bill % of % is already recorded', btrim(p_no), btrim(p_supplier);
  end if;
  if p_id is not null then
    perform 1 from public.supplier_bills where id = p_id for update;
    if not found then raise exception 'This bill no longer exists'; end if;
  end if;
  select array_agg(distinct (e->>'activity_id')::uuid) into acts from jsonb_array_elements(p_lines) e;
  perform 1 from public.activities a where a.id = any(acts) or a.id in (select l.activity_id from public.supplier_bill_lines l where l.bill_id = p_id) order by a.id for update;
  v := public.bill_closed_activity(p_id, acts);
  if v is not null then raise exception '% is closed. Reopen it first', v; end if;

  if p_id is null then
    insert into public.supplier_bills (supplier, bill_no, paid_on, currency, total, paid_thb, no_tax, pp36_thb, pnd54_thb)
    values (btrim(p_supplier), btrim(p_no), p_paid_on, p_currency, p_total, p_thb, coalesce(p_no_tax, false), case when not coalesce(p_no_tax, false) then p_pp36 end, case when not coalesce(p_no_tax, false) then p_pnd54 end) returning id into v_id;
  else
    update public.supplier_bills set supplier = btrim(p_supplier), bill_no = btrim(p_no), paid_on = p_paid_on, currency = p_currency, total = p_total, paid_thb = p_thb, no_tax = coalesce(p_no_tax, false),
           pp36_thb = case when not coalesce(p_no_tax, false) then p_pp36 end, pnd54_thb = case when not coalesce(p_no_tax, false) then p_pnd54 end where id = p_id;
    delete from public.supplier_bill_lines where bill_id = p_id;
  end if;
  tax := case when coalesce(p_no_tax, false) then 0 else coalesce(p_pp36, 0) + coalesce(p_pnd54, 0) end;
  for x in select e, o from jsonb_array_elements(p_lines) with ordinality t(e, o) order by o loop
    -- The last line takes the rounding, so the lines always add up to what was paid.
    a_thb := case when x.o = n then p_thb - used_thb else round(p_thb * (x.e->>'amount')::numeric / p_total, 2) end;
    a_tax := case when x.o = n then tax - used_tax else round(tax * (x.e->>'amount')::numeric / p_total, 2) end;
    used_thb := used_thb + a_thb; used_tax := used_tax + a_tax;
    insert into public.supplier_bill_lines (bill_id, activity_id, seq, label, amount, thb, tax_thb)
    values (v_id, (x.e->>'activity_id')::uuid, x.o, btrim(x.e->>'label'), (x.e->>'amount')::numeric, a_thb, a_tax);
  end loop;
  return v_id;
end $$;
revoke execute on function public.save_supplier_bill(uuid, text, text, date, numeric, numeric, boolean, numeric, numeric, jsonb, text) from public, anon;
grant execute on function public.save_supplier_bill(uuid, text, text, date, numeric, numeric, boolean, numeric, numeric, jsonb, text) to authenticated;
