-- Money in (owner-approved Dec 2026): one record per receipt / tax invoice. A receipt has one part or several;
-- each part is a payment, so every page that adds up payments keeps working.

create table public.receipts (
  id uuid primary key default gen_random_uuid(),
  receipt_no text not null unique check (receipt_no ~ '^T1[0-9]{4}(0[1-9]|1[0-2])[0-9]{3}$'),   -- T1 + year + month + running number
  date date not null,
  payer text not null check (length(btrim(payer)) between 1 and 200),
  amount_thb numeric(14,2) not null check (amount_thb > 0),        -- the full amount on the receipt, VAT included
  wht_thb numeric(14,2) not null default 0 check (wht_thb >= 0 and wht_thb < amount_thb),
  created_at timestamptz not null default now(), created_by uuid default public.current_staff_id() references public.staff(id) on delete set null,
  updated_at timestamptz not null default now(),
  -- One date for everything: the month in the number, the income and the commission.
  constraint receipts_month check (substr(receipt_no, 3, 6) = to_char(date, 'YYYYMM'))
);
create index receipts_date on public.receipts (date);

alter table public.payments
  add column receipt_id uuid references public.receipts(id) on delete cascade,
  add column part int,
  add column kind text not null default 'commission' check (kind in ('commission', 'activity', 'visa', 'career_test', 'other')),
  add column case_id uuid references public.cases(id),     -- Visa: empty while waiting for a case
  add column what text;                                     -- Activity and Other: what it was for
create index payments_receipt_id_idx on public.payments (receipt_id);
create index payments_case_id_idx on public.payments (case_id);
-- An amount to collect made by a receipt (Visa needs no invoice). It goes away with the receipt.
alter table public.receivables add column from_receipt boolean not null default false;

alter table public.receipts enable row level security;
revoke all on public.receipts from anon, authenticated;
grant select on public.receipts to authenticated;           -- written only through the functions below
create policy receipts_admin_read on public.receipts for select to authenticated using ((select public.is_admin()));
create policy receipts_viewer_read on public.receipts for select to authenticated using ((select public.is_viewer()));
create policy receipts_no_viewer_insert on public.receipts as restrictive for insert to authenticated with check (not (select public.is_viewer()));
create policy receipts_no_viewer_update on public.receipts as restrictive for update to authenticated using (not (select public.is_viewer())) with check (not (select public.is_viewer()));
create policy receipts_no_viewer_delete on public.receipts as restrictive for delete to authenticated using (not (select public.is_viewer()));
create trigger receipts_log after insert or update or delete on public.receipts for each row execute function public.log_changes();
create trigger receipts_updated_at before update on public.receipts for each row execute function public.set_updated_at();

-- ===== Late money: a round already checked or paid is not changed; the commission goes into the next open round.
create or replace function public.open_partner_pay_date(p_date date) returns date
language plpgsql stable security definer set search_path = '' as $$
declare s record;
begin
  for s in select coalesce(ps.partner_pay_date, ps.pay_date) as d from public.payout_schedules ps
            where ps.cycle = 'next_month' and ps.period_end >= p_date order by ps.period_start loop
    if not exists (select 1 from public.payouts p where p.recipient_type = 'partner' and p.pay_date = s.d and p.status <> 'draft') then
      return s.d;
    end if;
  end loop;
  raise exception 'No pay date is set up for % yet', to_char(p_date, 'FMDD Mon YYYY');
end $$;
revoke execute on function public.open_partner_pay_date(date) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.generate_payouts(p_cycle text, p_period_start date)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  sch public.payout_schedules; r public.payout_rules; x record; s record;
  n_staff int; amt numeric; pid uuid; created int := 0; pay date; partner_pay date;
begin
  if not public.is_admin() then raise exception 'Only admin can generate payouts'; end if;
  select * into sch from public.payout_schedules where cycle = p_cycle and period_start = p_period_start;
  if sch.id is null then raise exception 'No payout schedule for % starting %', p_cycle, p_period_start; end if;
  pay := public.open_pay_date(p_cycle, sch.period_start);
  partner_pay := public.open_partner_pay_date(sch.period_start);

  for x in
    select pl.id as pl_id, pl.revenue_ex_vat, rv.id as rv_id, rv.type, c.id as case_id, c.sub_agent_id, c.sub_agent_pct
    from public.payment_lines pl
    join public.payments p on p.id = pl.payment_id
    join public.receivables rv on rv.id = pl.receivable_id
    join public.cases c on c.id = rv.case_id
    where p.received_date between sch.period_start and sch.period_end and rv.type <> 'refund'
  loop
    r := public.rule_for(x.case_id, x.type);
    if r.id is not null and r.cycle = p_cycle and r.count_when = 'payment' and r.method <> 'manual' then
      if r.recipient = 'team' then
        select count(*) into n_staff from public.team_members where team_id = r.team_id and not public.has_left(staff_id, sch.period_start);
      else
        select count(*) into n_staff from public.case_staff where case_id = x.case_id and end_date is null and not public.has_left(staff_id, sch.period_start);
      end if;
      if n_staff > 0 and not (r.method = 'fixed_per_case' and exists (
            select 1 from public.payout_lines l where l.payout_rule_id = r.id and l.case_id = x.case_id)) then
        for s in
          select tm.staff_id from public.team_members tm where r.recipient = 'team' and tm.team_id = r.team_id and not public.has_left(tm.staff_id, sch.period_start)
          union all
          select cs.staff_id from public.case_staff cs where r.recipient = 'case_staff' and cs.case_id = x.case_id and cs.end_date is null and not public.has_left(cs.staff_id, sch.period_start)
        loop
          continue when exists (select 1 from public.payout_lines l join public.payouts po on po.id = l.payout_id
                                where l.payment_line_id = x.pl_id and l.payout_rule_id = r.id and po.staff_id = s.staff_id);
          amt := case when r.method = 'percent' then round(x.revenue_ex_vat * r.value / 100 / n_staff, 2)
                      else round(r.value / n_staff, 2) end;
          continue when amt = 0;
          pid := public.get_open_payout('staff', s.staff_id, null, pay);
          insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, payment_line_id, base_thb, share, amount)
          values (pid, 'commission', r.id, x.case_id, x.pl_id, x.revenue_ex_vat, round(1.0 / n_staff, 6), amt);
          created := created + 1;
        end loop;
      end if;
    end if;

    if x.sub_agent_id is not null and coalesce(x.sub_agent_pct, 0) > 0 and not exists (
         select 1 from public.payout_lines l where l.payment_line_id = x.pl_id and l.line_type = 'sub_agent') then
      pid := public.get_open_payout('partner', null, x.sub_agent_id, partner_pay);
      insert into public.payout_lines (payout_id, line_type, case_id, payment_line_id, base_thb, share, amount)
      values (pid, 'sub_agent', x.case_id, x.pl_id, round(x.revenue_ex_vat * 1.07, 2), x.sub_agent_pct / 100,
              round(x.revenue_ex_vat * 1.07 * x.sub_agent_pct / 100, 2));
      created := created + 1;
    end if;
  end loop;

  for x in
    select distinct on (su.case_id, su.stage_id) su.id as su_id, su.case_id, su.stage_id
    from public.stage_updates su
    where su.status = 'completed' and su.date between sch.period_start and sch.period_end
    order by su.case_id, su.stage_id, su.date
  loop
    for r in select pr.* from public.payout_rules pr join public.cases c on c.id = x.case_id
             where pr.category_id = c.category_id and pr.count_when = 'stage' and pr.count_stage_id = x.stage_id
               and pr.cycle = p_cycle and pr.method <> 'manual' and pr.effective_intake <= c.intake
             order by pr.effective_intake desc limit 1
    loop
      continue when exists (select 1 from public.payout_lines l where l.payout_rule_id = r.id and l.case_id = x.case_id);
      if r.recipient = 'team' then
        select count(*) into n_staff from public.team_members where team_id = r.team_id and not public.has_left(staff_id, sch.period_start);
      else
        select count(*) into n_staff from public.case_staff where case_id = x.case_id and end_date is null and not public.has_left(staff_id, sch.period_start);
      end if;
      continue when n_staff = 0;
      for s in
        select tm.staff_id from public.team_members tm where r.recipient = 'team' and tm.team_id = r.team_id and not public.has_left(tm.staff_id, sch.period_start)
        union all
        select cs.staff_id from public.case_staff cs where r.recipient = 'case_staff' and cs.case_id = x.case_id and cs.end_date is null and not public.has_left(cs.staff_id, sch.period_start)
      loop
        pid := public.get_open_payout('staff', s.staff_id, null, pay);
        insert into public.payout_lines (payout_id, line_type, payout_rule_id, case_id, stage_update_id, share, amount)
        values (pid, 'commission', r.id, x.case_id, x.su_id, round(1.0 / n_staff, 6), round(r.value / n_staff, 2));
        created := created + 1;
      end loop;
    end loop;
  end loop;
  return created;
end $function$;

-- ===== Commission from this receipt is in a round that is already checked or paid.
create or replace function public.receipt_locked(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.payments pm join public.payment_lines pl on pl.payment_id = pm.id
                   join public.payout_lines l on l.payment_line_id = pl.id join public.payouts p on p.id = l.payout_id
                  where pm.receipt_id = p_id and p.status <> 'draft')
$$;
revoke execute on function public.receipt_locked(uuid) from public, anon;
grant execute on function public.receipt_locked(uuid) to authenticated;

-- The same, for a list of receipts.
create or replace function public.locked_receipts(p_from date, p_to date) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select r.id from public.receipts r where r.date between p_from and p_to
     and (public.is_admin() or public.is_viewer()) and public.receipt_locked(r.id)
$$;
revoke execute on function public.locked_receipts(date, date) from public, anon;
grant execute on function public.locked_receipts(date, date) to authenticated;

create or replace function public.drop_receipt_payments(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  for p in select id, case_id, kind from public.payments where receipt_id = p_id loop
    perform public.delete_payment(p.id);
    if p.kind = 'visa' and p.case_id is not null then
      delete from public.receivables r where r.case_id = p.case_id and r.from_receipt
         and not exists (select 1 from public.payment_lines l where l.receivable_id = r.id)
         and not exists (select 1 from public.invoice_lines l where l.receivable_id = r.id);
    end if;
  end loop;
end $$;
revoke execute on function public.drop_receipt_payments(uuid) from public, anon, authenticated;

-- Add (p_id null) or change a receipt with its parts, in one step.
-- p_parts: [{kind, amount, invoice_id, lines: [{receivable_id, amount}], case_id, what}]
create or replace function public.save_receipt(
  p_id uuid, p_no text, p_date date, p_payer text, p_amount numeric, p_wht numeric, p_parts jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.receipts; v_no text := upper(btrim(p_no)); v_wht numeric := coalesce(p_wht, 0); x record; n int; i int := 0;
  cum numeric := 0; w numeric; amt numeric; pid uuid; inv public.invoices; rv uuid; k text; same boolean; made timestamptz; v_case uuid; old_cases uuid[]; bad boolean;
begin
  if not public.is_admin() then raise exception 'Only admin records money in'; end if;
  if v_no is null or v_no !~ '^T1[0-9]{4}(0[1-9]|1[0-2])[0-9]{3}$' then raise exception 'The receipt number should look like T1202701008'; end if;
  if p_date is null then raise exception 'Enter the date on the receipt'; end if;
  if substr(v_no, 3, 6) <> to_char(p_date, 'YYYYMM') then
    raise exception 'The number % belongs to another month than the date %', v_no, to_char(p_date, 'FMDD Mon YYYY');
  end if;
  if exists (select 1 from public.receipts q where q.receipt_no = v_no and q.id is distinct from p_id) then raise exception '% is already recorded', v_no; end if;
  if nullif(btrim(p_payer), '') is null then raise exception 'Enter the payer'; end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) then raise exception 'Enter the amount on the receipt'; end if;
  if v_wht < 0 or v_wht >= p_amount or v_wht <> round(v_wht, 2) then raise exception 'Tax withheld must be less than the amount'; end if;

  n := coalesce(jsonb_array_length(p_parts), 0);
  if n = 0 then raise exception 'Choose what it is for'; end if;
  select bool_or(coalesce((e->>'amount')::numeric, 0) <= 0 or (e->>'amount')::numeric <> round((e->>'amount')::numeric, 2)) into bad from jsonb_array_elements(p_parts) e;
  if bad then raise exception 'Enter an amount for every part'; end if;
  if (select sum((e->>'amount')::numeric) from jsonb_array_elements(p_parts) e) <> p_amount then raise exception 'The parts must add up to the receipt'; end if;
  if exists (select 1 from jsonb_array_elements(p_parts) e
              group by e->>'kind', e->>'invoice_id', e->>'case_id', lower(btrim(coalesce(e->>'what', ''))) having count(*) > 1) then
    raise exception 'Two parts are for the same thing. Join them into one';
  end if;

  if p_id is not null then
    select * into r from public.receipts where id = p_id for update;
    if r.id is null then raise exception 'This receipt no longer exists'; end if;
    -- Nothing about the money changed: only the number or the payer. Always allowed.
    select r.date = p_date and r.amount_thb = p_amount and r.wht_thb = v_wht
       and (select count(*) from public.payments where receipt_id = p_id) = n
       and not exists (select 1 from jsonb_array_elements(p_parts) e where not exists (
             select 1 from public.payments pm where pm.receipt_id = p_id and pm.kind = e->>'kind'
                and pm.invoice_id is not distinct from (e->>'invoice_id')::uuid and pm.case_id is not distinct from (e->>'case_id')::uuid
                and coalesce(pm.what, '') = coalesce(btrim(e->>'what'), '') and pm.received_thb + pm.wht_thb = (e->>'amount')::numeric
                and (e->'lines' is null or jsonb_typeof(e->'lines') <> 'array' or not exists (
                      select 1 from jsonb_array_elements(e->'lines') q left join public.payment_lines l
                        on l.payment_id = pm.id and l.receivable_id = (q->>'receivable_id')::uuid
                       where coalesce(l.amount, 0) <> (q->>'amount')::numeric)))) into same;
    if not same and public.receipt_locked(p_id) then
      raise exception 'The commission from this receipt is already checked or paid, so only the number and the payer can change. Correct the amount in the next round';
    end if;
    if same then
      update public.receipts set receipt_no = v_no, payer = btrim(p_payer) where id = p_id;
      return p_id;
    end if;
    made := r.created_at;
    select array_agg(case_id) into old_cases from public.payments where receipt_id = p_id and case_id is not null;
    perform public.drop_receipt_payments(p_id);
    update public.receipts set receipt_no = v_no, date = p_date, payer = btrim(p_payer), amount_thb = p_amount, wht_thb = v_wht where id = p_id;
  else
    insert into public.receipts (receipt_no, date, payer, amount_thb, wht_thb) values (v_no, p_date, btrim(p_payer), p_amount, v_wht) returning * into r;
    made := r.created_at;
  end if;

  for x in select e from jsonb_array_elements(p_parts) with ordinality t(e, o) order by o loop
    i := i + 1; k := x.e->>'kind'; amt := (x.e->>'amount')::numeric; v_case := null;
    -- Tax withheld is shared by the size of each part, to the satang.
    w := round(v_wht * (cum + amt) / p_amount, 2) - round(v_wht * cum / p_amount, 2);
    cum := cum + amt;
    if k = 'commission' then
      select * into inv from public.invoices where id = (x.e->>'invoice_id')::uuid for update;
      if inv.id is null then raise exception 'Choose the invoice'; end if;
      if inv.status not in ('issued', 'partially_paid') then raise exception 'Invoice % is not waiting for money', coalesce(inv.invoice_no, '(draft)'); end if;
      if jsonb_typeof(x.e->'lines') = 'array' then
        if not exists (select 1 from jsonb_array_elements(x.e->'lines') q where (q->>'amount')::numeric > 0) then raise exception 'Enter how much of each student was paid'; end if;
        if exists (select 1 from jsonb_array_elements(x.e->'lines') q where (q->>'amount')::numeric < 0
              or (q->>'amount')::numeric > coalesce((select sum(il.amount) from public.invoice_lines il where il.invoice_id = inv.id and il.receivable_id = (q->>'receivable_id')::uuid), 0)
                   - coalesce((select sum(l.amount) from public.payment_lines l where l.receivable_id = (q->>'receivable_id')::uuid), 0)) then
          raise exception 'A student cannot be paid more than what is left on the invoice';
        end if;
        pid := public.record_payment(inv.id, p_date, amt - w, 0, w, x.e->'lines');
      else
        pid := public.record_payment(inv.id, p_date, amt - w, 0, w, null);
      end if;
    elsif k = 'visa' then
      v_case := (x.e->>'case_id')::uuid;
      if v_case is null then
        insert into public.payments (received_date, received_thb, wht_thb) values (p_date, amt - w, w) returning id into pid;
      else
        if not exists (select 1 from public.cases c join public.categories g on g.id = c.category_id where c.id = v_case and g.name_en = 'Visa') then
          raise exception 'Choose a Visa case';
        end if;
        -- The fee waiting to be billed on this case, or a new one: no invoice is needed for Visa.
        select q.id into rv from public.receivables q where q.case_id = v_case and q.type = 'service_fee' and q.status = 'expected'
           and not exists (select 1 from public.invoice_lines il join public.invoices v on v.id = il.invoice_id where il.receivable_id = q.id and v.status <> 'cancelled')
         order by q.created_at limit 1;
        if rv is null then
          insert into public.receivables (type, payer_type, payer_name, case_id, application_id, income_term_id, amount, currency, expected_date, from_receipt)
          select 'service_fee', 'individual', btrim(p_payer), v_case, a.id, a.term, amt, 'THB', p_date, true
            from (select 1) one left join lateral (
                   select ap.id, it.id as term from public.applications ap left join public.income_terms it on it.product_id = ap.product_id and it.type = 'service_fee'
                      and not exists (select 1 from public.receivables z where z.application_id = ap.id and z.income_term_id = it.id)
                    where ap.case_id = v_case order by it.seq nulls last limit 1) a on true
          returning id into rv;
        else
          update public.receivables set amount = amt, currency = 'THB' where id = rv;
        end if;
        pid := public.record_payment(null, p_date, amt - w, 0, w, jsonb_build_array(jsonb_build_object('receivable_id', rv, 'amount', amt)));
      end if;
    elsif k in ('activity', 'career_test', 'other') then
      if k <> 'career_test' and nullif(btrim(x.e->>'what'), '') is null then
        raise exception '%', case k when 'activity' then 'Enter the activity' else 'Enter the kind of income' end;
      end if;
      insert into public.payments (received_date, received_thb, wht_thb) values (p_date, amt - w, w) returning id into pid;
    else
      raise exception 'Choose what it is for';
    end if;
    update public.payments set receipt_id = r.id, part = i, kind = k, case_id = v_case, created_at = made,
           what = case when k in ('activity', 'other') then nullif(btrim(x.e->>'what'), '') end
     where id = pid;
  end loop;

  -- Work out the commission straight away.
  if exists (select 1 from jsonb_array_elements(p_parts) e where e->>'kind' = 'commission' or (e->>'kind' = 'visa' and e->>'case_id' is not null)) then
    perform public.generate_payouts('next_month', date_trunc('month', p_date)::date);
  end if;
  perform public.recount_visa(old_cases);
  return r.id;
end $$;
revoke execute on function public.save_receipt(uuid, text, date, text, numeric, numeric, jsonb) from public, anon;
grant execute on function public.save_receipt(uuid, text, date, text, numeric, numeric, jsonb) to authenticated;

-- A visa case is paid once, from its first receipt. When that receipt goes, another receipt of the case takes over.
create or replace function public.recount_visa(p_cases uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
declare m date;
begin
  for m in select distinct date_trunc('month', p.received_date)::date from public.payments p
            where p.receipt_id is not null and p.kind = 'visa' and p.case_id = any(p_cases) order by 1 loop
    perform public.generate_payouts('next_month', m);
  end loop;
end $$;
revoke execute on function public.recount_visa(uuid[]) from public, anon, authenticated;

create or replace function public.delete_receipt(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_cases uuid[];
begin
  if not public.is_admin() then raise exception 'Only admin can delete a receipt'; end if;
  if public.receipt_locked(p_id) then
    raise exception 'The commission from this receipt is already checked or paid, so it cannot be deleted. Correct it in the next round';
  end if;
  select array_agg(case_id) into v_cases from public.payments where receipt_id = p_id and case_id is not null;
  perform public.drop_receipt_payments(p_id);
  delete from public.receipts where id = p_id;
  perform public.recount_visa(v_cases);
end $$;
revoke execute on function public.delete_receipt(uuid) from public, anon;
grant execute on function public.delete_receipt(uuid) to authenticated;

-- Advisor: the receipt number and the kind of income. No payer and no free text (they can hold family names).
create or replace view analytics.payments as
  select p.id, p.invoice_id, p.received_date, p.received_thb, p.wht_thb, p.vat_thb, p.revenue_ex_vat, r.receipt_no, p.kind
  from public.payments p left join public.receipts r on r.id = p.receipt_id;
grant select on analytics.payments to advisor_ro;
